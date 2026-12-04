import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import mysql from "mysql2/promise";
import { USERS, loginAs, reseed, type Client } from "./helpers";
import { archiveOldAudit } from "@/lib/audit-retention";

// Old audit entries are written to a file and then removed from the table. These tests call the archiving
// directly on the database the app uses (DATABASE_URL), with a temporary folder and a fixed clock.

const DATABASE_URL = process.env.DATABASE_URL;
const NOW = new Date("2026-12-04T10:00:00.000Z");
const day = (iso: string) => new Date(iso);

let conn: mysql.Connection;
let dir: string;
let admin: Client;

const insert = async (iso: string, action: string, details: unknown = null) => {
  const [r] = await conn.query(
    "INSERT INTO audit_log (created_at, actor_id, actor_name, action, entity, entity_id, details) VALUES (?, 1, 'Test', ?, 'plan', 7, ?)",
    [day(iso), action, details === null ? null : JSON.stringify(details)]
  );
  return (r as mysql.ResultSetHeader).insertId;
};
const count = async (where = "1=1") => ((await conn.query(`SELECT COUNT(*) AS n FROM audit_log WHERE ${where}`))[0] as any[])[0].n as number;
const readFile = (f: string) =>
  zlib.gunzipSync(fs.readFileSync(f)).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

describe.skipIf(!DATABASE_URL)("audit log retention", () => {
  beforeAll(async () => {
    await reseed();
    conn = await mysql.createConnection({ uri: DATABASE_URL!, timezone: "Z" });
    await conn.query("SET time_zone = '+00:00'");
    admin = await loginAs(USERS.admin);
  });
  afterAll(async () => {
    await conn?.end();
  });

  const fresh = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "hrd-audit-"));
  };

  it("moves entries older than 3 months to a file and keeps the recent ones", async () => {
    fresh();
    const old1 = await insert("2026-08-15T09:00:00Z", "ret.old1", { note: "hello", password: "p", nested: { token: "x" } });
    const old2 = await insert("2026-09-03T23:59:59Z", "ret.old2");
    const edge = await insert("2026-09-04T10:00:01Z", "ret.edge"); // 1 second inside the 3 months
    const recent = await insert("2026-12-01T09:00:00Z", "ret.recent");

    const r = await archiveOldAudit({ now: NOW, dir });
    expect(r.skipped).toBeUndefined();
    expect(r.archived).toBeGreaterThanOrEqual(2);

    expect(await count(`id IN (${old1}, ${old2})`)).toBe(0);
    expect(await count(`id IN (${edge}, ${recent})`)).toBe(2);

    const lines = r.files.flatMap(readFile);
    const l1 = lines.find((l) => l.id === old1)!;
    expect(l1).toMatchObject({ action: "ret.old1", actorName: "Test", entity: "plan", entityId: 7, createdAt: "2026-08-15T09:00:00.000Z" });
    expect(l1.details.note).toBe("hello");
    expect(lines.some((l) => l.id === old2)).toBe(true);
    expect(lines.some((l) => l.id === edge || l.id === recent)).toBe(false);
  });

  it("leaves a trace of the run in the table and the archive is private to the app user", async () => {
    fresh();
    await insert("2026-01-01T00:00:00Z", "ret.trace");
    const r = await archiveOldAudit({ now: NOW, dir });
    expect(r.archived).toBe(1);
    const [rows] = await conn.query("SELECT details FROM audit_log WHERE action = 'audit.archive' ORDER BY id DESC LIMIT 1");
    const d = JSON.parse((rows as any[])[0].details);
    expect(d.archived).toBe(1);
    expect(d.files).toEqual([path.basename(r.files[0])]);
    if (process.platform !== "win32") {
      expect(fs.statSync(dir).mode & 0o077).toBe(0);
      expect(fs.statSync(r.files[0]).mode & 0o077).toBe(0);
    }
    // the same run is not repeated: nothing old is left
    expect((await archiveOldAudit({ now: NOW, dir })).archived).toBe(0);
  });

  it("works through many entries in batches, with one file per batch and no entry lost or repeated", async () => {
    fresh();
    const ids: number[] = [];
    for (let i = 0; i < 7; i++) ids.push(await insert("2026-03-10T08:00:00Z", `ret.batch${i}`));
    const r = await archiveOldAudit({ now: NOW, dir, batchSize: 3 });
    expect(r.files.length).toBeGreaterThanOrEqual(3);
    const archivedIds = r.files.flatMap(readFile).map((l) => l.id);
    expect(new Set(archivedIds).size).toBe(archivedIds.length);
    for (const id of ids) expect(archivedIds).toContain(id);
    expect(await count(`id IN (${ids.join(",")})`)).toBe(0);
  });

  it("keeps the entries when the file cannot be written", async () => {
    const id = await insert("2026-02-02T08:00:00Z", "ret.nofile");
    const blocker = path.join(os.tmpdir(), `hrd-audit-block-${Date.now()}`);
    fs.writeFileSync(blocker, "a file, not a folder");
    await expect(archiveOldAudit({ now: NOW, dir: path.join(blocker, "sub") })).rejects.toThrow();
    expect(await count(`id = ${id}`)).toBe(1);
    // and it is archived once the folder is fine
    fresh();
    await archiveOldAudit({ now: NOW, dir });
    expect(await count(`id = ${id}`)).toBe(0);
  });

  it("a run interrupted after the file was written does not duplicate entries on the next run", async () => {
    fresh();
    const id = await insert("2026-04-04T08:00:00Z", "ret.crash");
    const first = await archiveOldAudit({ now: NOW, dir });
    const file = first.files.find((f) => readFile(f).some((l) => l.id === id))!;
    // put the row back, as if the delete had never happened
    await conn.query(
      "INSERT INTO audit_log (id, created_at, actor_id, actor_name, action, entity, entity_id) VALUES (?, ?, 1, 'Test', 'ret.crash', 'plan', 7)",
      [id, day("2026-04-04T08:00:00Z")]
    );
    const second = await archiveOldAudit({ now: NOW, dir });
    expect(second.files).toContain(file); // same name, rewritten in place
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toHaveLength(0);
    const all = fs.readdirSync(dir).flatMap((f) => readFile(path.join(dir, f))).filter((l) => l.id === id);
    expect(all).toHaveLength(1);
  });

  it("does nothing when turned off, and the log keeps working", async () => {
    const id = await insert("2025-01-01T00:00:00Z", "ret.off");
    const r = await archiveOldAudit({ now: NOW, months: 0, dir: path.join(os.tmpdir(), "hrd-audit-never") });
    expect(r.skipped).toBe("disabled");
    expect(await count(`id = ${id}`)).toBe(1);
    await conn.query("DELETE FROM audit_log WHERE id = ?", [id]);
  });

  it("only one run at a time", async () => {
    fresh();
    const id = await insert("2026-05-05T08:00:00Z", "ret.lock");
    const [a, b] = await Promise.all([archiveOldAudit({ now: NOW, dir }), archiveOldAudit({ now: NOW, dir })]);
    expect(a.archived + b.archived).toBe(1);
    expect(await count(`id = ${id}`)).toBe(0);
  });

  it("the administrator's audit endpoint tells the UI how long entries stay in the table", async () => {
    const res = await admin.get("/api/admin/audit?limit=1");
    expect(res.status).toBe(200);
    expect(typeof res.body.retentionMonths).toBe("number");
  });
});
