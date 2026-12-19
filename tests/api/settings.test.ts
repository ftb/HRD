import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { Client, USERS, loginAs, reseed } from "./helpers";

let original: string;

beforeAll(async () => {
  await reseed();
  original = (await new Client().get("/api/admin/settings")).body.settingsMap.organization_name;
});

afterAll(async () => {
  await (await loginAs(USERS.admin)).patch("/api/admin/settings", { key: "organization_name", value: original });
});

describe("organization name", () => {
  it("is readable before sign-in (the login screen shows it) without leaking other settings", async () => {
    const res = await new Client().get("/api/admin/settings");
    expect(res.status).toBe(200);
    expect(res.body.settingsMap.organization_name).toBeTruthy();
    expect(Object.keys(res.body.settingsMap).sort()).toEqual(["default_language", "enabled_languages", "organization_name"]);
  });

  it("employees and managers cannot change it", async () => {
    for (const who of ["alex", "sarah"] as const) {
      const res = await (await loginAs(USERS[who])).patch("/api/admin/settings", { key: "organization_name", value: "Hacked Inc" });
      expect(res.status).toBe(403);
    }
    expect((await new Client().patch("/api/admin/settings", { key: "organization_name", value: "Hacked Inc" })).status).toBe(403);
    expect((await new Client().get("/api/admin/settings")).body.settingsMap.organization_name).toBe(original);
  });

  it("HR cannot change it", async () => {
    const res = await (await loginAs(USERS.hr)).patch("/api/admin/settings", { key: "organization_name", value: "Not by HR" });
    expect(res.status).toBe(403);
    expect((await new Client().get("/api/admin/settings")).body.settingsMap.organization_name).not.toBe("Not by HR");
  });

  it("the administrator can change it and everyone sees the new value", async () => {
    const name = "Acme admin S.p.A.";
    const res = await (await loginAs(USERS.admin)).patch("/api/admin/settings", { key: "organization_name", value: name });
    expect(res.status).toBe(200);
    expect((await new Client().get("/api/admin/settings")).body.settingsMap.organization_name).toBe(name);
    expect((await (await loginAs(USERS.alex)).get("/api/admin/settings")).body.settingsMap.organization_name).toBe(name);
  });

  it("rejects a request without key or value", async () => {
    const admin = await loginAs(USERS.admin);
    expect((await admin.patch("/api/admin/settings", { value: "x" })).status).toBe(400);
    expect((await admin.patch("/api/admin/settings", { key: "organization_name" })).status).toBe(400);
  });
});

// Needs direct DB access, so it runs only when DATABASE_URL is given to the test process.
describe.skipIf(!process.env.DATABASE_URL)("informational settings that are no longer used", () => {
  it("are not created, and rows left by older installations are deleted when settings are read", async () => {
    const admin = await loginAs(USERS.admin);
    const keys = (body: any) => body.settings.map((s: { key: string }) => s.key);
    expect(keys((await admin.get("/api/admin/settings")).body)).not.toEqual(
      expect.arrayContaining(["project_specification"])
    );

    const conn = await mysql.createConnection(process.env.DATABASE_URL!);
    try {
      await conn.query(
        "INSERT INTO system_settings (`key`, value, description) VALUES ('project_specification', 'x', 'old'), ('database_engine', 'x', 'old')"
      );
      const res = await admin.get("/api/admin/settings");
      expect(keys(res.body)).not.toContain("project_specification");
      expect(keys(res.body)).not.toContain("database_engine");
      expect(res.body.settingsMap.organization_name).toBeTruthy(); // the real settings are untouched

      const [rows] = await conn.query("SELECT `key` FROM system_settings WHERE `key` IN ('project_specification','database_engine')");
      expect(rows as unknown[]).toHaveLength(0);
    } finally {
      await conn.end();
    }
  });
});
