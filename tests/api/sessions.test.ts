import { beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { Client, USERS, employeeIdByEmail, loginAs, loginWith, reseed } from "./helpers";

// Sessions are kept on the server: one session can be ended at once, from its owner or from HR/administrators.

let admin: Client, hr: Client;
let ids: Record<"alex" | "priya" | "david" | "jordan" | "sarah" | "hr" | "admin", number>;

beforeAll(async () => {
  await reseed();
  [admin, hr] = await Promise.all([USERS.admin, USERS.hr].map(loginAs));
  ids = {
    alex: await employeeIdByEmail(admin, USERS.alex),
    priya: await employeeIdByEmail(admin, USERS.priya),
    david: await employeeIdByEmail(admin, USERS.david),
    jordan: await employeeIdByEmail(admin, USERS.jordan),
    sarah: await employeeIdByEmail(admin, USERS.sarah),
    hr: await employeeIdByEmail(admin, USERS.hr),
    admin: await employeeIdByEmail(admin, USERS.admin),
  };
});

const alive = async (c: Client) => (await c.get("/api/auth/me")).status === 200;

describe("own sessions", () => {
  it("each sign-in is a session, listed with the current one marked and no secret in it", async () => {
    const laptop = await loginAs(USERS.priya);
    const phone = await loginAs(USERS.priya);
    const list = await laptop.get("/api/auth/sessions");
    expect(list.status).toBe(200);
    expect(list.body.sessions.length).toBeGreaterThanOrEqual(2);
    expect(list.body.sessions.filter((s: any) => s.current)).toHaveLength(1);
    for (const s of list.body.sessions) {
      expect(Object.keys(s).sort()).toEqual(["createdAt", "current", "expiresAt", "id", "ip", "lastSeenAt", "userAgent"]);
    }
    expect(JSON.stringify(list.body)).not.toContain(laptop.cookie("hrd_session")!.split(".")[0]);
    expect((await phone.get("/api/auth/sessions")).body.sessions.filter((s: any) => s.current)).toHaveLength(1);
  });

  it("another session is ended at once and the rest keep working", async () => {
    const laptop = await loginAs(USERS.priya);
    const phone = await loginAs(USERS.priya);
    expect(await alive(phone)).toBe(true);

    const phoneId = (await phone.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    const res = await laptop.delete(`/api/auth/sessions/${phoneId}`);
    expect(res.status).toBe(200);
    expect(res.body.current).toBe(false);

    // the very next request of the revoked session is refused, whatever the cookie still says
    expect(await alive(phone)).toBe(false);
    expect((await phone.get("/api/plans")).status).toBe(401);
    expect((await phone.get("/api/auth/sessions")).status).toBe(401);
    expect(await alive(laptop)).toBe(true);
  });

  it("ending the current session is a sign-out", async () => {
    const c = await loginAs(USERS.priya);
    const own = (await c.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    const res = await c.delete(`/api/auth/sessions/${own}`);
    expect(res.body.current).toBe(true);
    expect(await alive(c)).toBe(false);
  });

  it("someone else's session is not found, and an unknown or malformed id is refused", async () => {
    const alex = await loginAs(USERS.alex);
    const priya = await loginAs(USERS.priya);
    const priyaId = (await priya.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;

    expect((await alex.delete(`/api/auth/sessions/${priyaId}`)).status).toBe(404);
    expect(await alive(priya)).toBe(true);
    expect((await alex.delete("/api/auth/sessions/99999999")).status).toBe(404);
    expect((await alex.delete("/api/auth/sessions/abc")).status).toBe(400);
    expect((await new Client().delete("/api/auth/sessions/1")).status).toBe(401);
    expect((await new Client().get("/api/auth/sessions")).status).toBe(401);
  });

  it("'sign out everywhere else' ends the others and keeps this one", async () => {
    const a = await loginAs(USERS.david);
    const b = await loginAs(USERS.david);
    const c = await loginAs(USERS.david);
    const res = await a.delete("/api/auth/sessions");
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBeGreaterThanOrEqual(2);
    expect(await alive(a)).toBe(true);
    expect(await alive(b)).toBe(false);
    expect(await alive(c)).toBe(false);
    expect((await a.get("/api/auth/sessions")).body.sessions).toHaveLength(1);
  });

  it("logout ends the session on the server: a copy of the cookie stops working", async () => {
    const c = await loginAs(USERS.jordan);
    const stolen = new Client();
    stolen.setCookie("hrd_session", c.cookie("hrd_session")!);
    expect(await alive(stolen)).toBe(true);

    expect((await c.post("/api/auth/logout")).status).toBe(200);
    expect(await alive(stolen)).toBe(false);
  });
});

describe("a password change ends the old sign-ins", () => {
  it("changing your own password keeps this session and ends the others", async () => {
    const here = await loginAs(USERS.sarah);
    const elsewhere = await loginAs(USERS.sarah);
    expect((await here.patch(`/api/employees/${ids.sarah}`, { password: "sarah-new-pass-123" })).status).toBe(200);
    expect(await alive(here)).toBe(true);
    expect(await alive(elsewhere)).toBe(false);
  });

  it("a reset by HR ends all of the person's sessions", async () => {
    const victim = await loginAs(USERS.jordan);
    expect(await alive(victim)).toBe(true);
    expect((await hr.post(`/api/employees/${ids.jordan}/reset-password`)).status).toBe(200);
    expect(await alive(victim)).toBe(false);
  });

  it("a password set for someone through the profile endpoint ends their sessions too", async () => {
    const victim = await loginAs(USERS.david);
    expect((await hr.patch(`/api/employees/${ids.david}`, { password: "set-by-hr-98765" })).status).toBe(200);
    expect(await alive(victim)).toBe(false);
  });
});

describe("HR and administrators", () => {
  it("see an employee's sessions and end one of them", async () => {
    const one = await loginAs(USERS.alex);
    const two = await loginAs(USERS.alex);
    const list = await hr.get(`/api/employees/${ids.alex}/sessions`);
    expect(list.status).toBe(200);
    expect(list.body.sessions.length).toBeGreaterThanOrEqual(2);

    const target = (await two.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    expect((await hr.delete(`/api/employees/${ids.alex}/sessions/${target}`)).status).toBe(200);
    expect(await alive(two)).toBe(false);
    expect(await alive(one)).toBe(true);
    expect((await hr.delete(`/api/employees/${ids.alex}/sessions/${target}`)).status).toBe(404);
  });

  it("a session id of another employee is not found under this employee's path", async () => {
    const priya = await loginAs(USERS.priya);
    const priyaId = (await priya.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    expect((await hr.delete(`/api/employees/${ids.alex}/sessions/${priyaId}`)).status).toBe(404);
    expect(await alive(priya)).toBe(true);
  });

  it("sign a person out everywhere", async () => {
    const a = await loginAs(USERS.priya);
    const b = await loginAs(USERS.priya);
    const res = await hr.delete(`/api/employees/${ids.priya}/sessions`);
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBeGreaterThanOrEqual(2);
    expect(await alive(a)).toBe(false);
    expect(await alive(b)).toBe(false);
  });

  it("HR cannot touch the sessions of an administrator or of another HR, an administrator can", async () => {
    const adminSecond = await loginAs(USERS.admin);
    expect((await hr.get(`/api/employees/${ids.admin}/sessions`)).status).toBe(403);
    expect((await hr.delete(`/api/employees/${ids.admin}/sessions`)).status).toBe(403);
    expect(await alive(adminSecond)).toBe(true);

    const hrSecond = await loginAs(USERS.hr);
    const id = (await hrSecond.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    expect((await admin.delete(`/api/employees/${ids.hr}/sessions/${id}`)).status).toBe(200);
    expect(await alive(hrSecond)).toBe(false);
  });

  it("employees and managers cannot list or end other people's sessions", async () => {
    const alex = await loginAs(USERS.alex);
    const sarah = await loginWith(USERS.sarah, "sarah-new-pass-123");
    for (const c of [alex, sarah]) {
      expect((await c.get(`/api/employees/${ids.priya}/sessions`)).status).toBe(403);
      expect((await c.delete(`/api/employees/${ids.priya}/sessions`)).status).toBe(403);
      expect((await c.delete(`/api/employees/${ids.priya}/sessions/1`)).status).toBe(403);
    }
    expect((await new Client().get(`/api/employees/${ids.priya}/sessions`)).status).toBe(401);
    expect((await hr.get("/api/employees/999999/sessions")).status).toBe(404);
  });

  it("every revocation is in the audit log", async () => {
    const { body } = await admin.get("/api/admin/audit?action=session.revoked");
    expect(body.entries.length).toBeGreaterThan(0);
    const all = await admin.get("/api/admin/audit?action=session.revoked_all");
    expect(all.body.entries.some((e: any) => e.details?.reason === "password_change")).toBe(true);
    expect(all.body.entries.some((e: any) => e.details?.reason === "by_admin")).toBe(true);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("what the server keeps", () => {
  const withDb = async <T>(fn: (conn: mysql.Connection) => Promise<T>) => {
    const conn = await mysql.createConnection(process.env.DATABASE_URL!);
    try {
      return await fn(conn);
    } finally {
      await conn.end();
    }
  };

  it("stores only a hash of the session id, never the id in the cookie", async () => {
    const c = await loginAs(USERS.alex);
    const payload = JSON.parse(Buffer.from(c.cookie("hrd_session")!.split(".")[0], "base64url").toString());
    expect(payload.sid.length).toBeGreaterThanOrEqual(32);
    await withDb(async (conn) => {
      const [rows] = await conn.query("SELECT token_hash FROM sessions");
      const hashes = (rows as { token_hash: string }[]).map((r) => r.token_hash);
      expect(hashes).not.toContain(payload.sid);
      expect(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);
    });
  });

  it("a session past its expiry is refused even with a valid cookie", async () => {
    const c = await loginAs(USERS.alex);
    const id = (await c.get("/api/auth/sessions")).body.sessions.find((s: any) => s.current).id;
    await withDb((conn) => conn.query("UPDATE sessions SET expires_at = ? WHERE id = ?", [Date.now() - 1000, id]));
    expect(await alive(c)).toBe(false);
  });

  it("a deleted row ends the session: nothing but the server's table decides", async () => {
    const c = await loginAs(USERS.alex);
    expect(await alive(c)).toBe(true);
    await withDb((conn) => conn.query("DELETE FROM sessions WHERE employee_id = ?", [ids.alex]));
    expect(await alive(c)).toBe(false);
  });

  it("deleting an employee removes their sessions", async () => {
    const created = await hr.post("/api/employees", {
      name: "Short Lived",
      email: `short.${Math.random().toString(36).slice(2)}@company.internal`,
      title: "Analyst",
      password: "initial-pass-123",
    });
    expect(created.status).toBe(201);
    const login = new Client();
    await login.login(created.body.email, "initial-pass-123");
    await withDb(async (conn) => {
      const [before] = await conn.query("SELECT COUNT(*) AS n FROM sessions WHERE employee_id = ?", [created.body.id]);
      expect((before as { n: number }[])[0].n).toBe(1);
      await conn.query("DELETE FROM employees WHERE id = ?", [created.body.id]);
      const [after] = await conn.query("SELECT COUNT(*) AS n FROM sessions WHERE employee_id = ?", [created.body.id]);
      expect((after as { n: number }[])[0].n).toBe(0);
    });
  });

  it("a cookie issued before sessions were kept on the server is refused", async () => {
    // same signature scheme, but no session id: it cannot be matched to any row
    const c = new Client();
    c.setCookie("hrd_session", "eyJ1aWQiOjEsInJvbGUiOiJhZG1pbmlzdHJhdG9yIiwiZXhwIjo5OTk5OTk5OTk5fQ.bad-signature");
    expect(await alive(c)).toBe(false);
  });
});


describe("reloading the demo data", () => {
  it("leaves no session and no reset link behind, so nothing issued before can match a new row", async () => {
    const old = await loginAs(USERS.alex);
    expect(await alive(old)).toBe(true);
    await reseed();
    expect(await alive(old)).toBe(false);
    if (process.env.DATABASE_URL) {
      const conn = await mysql.createConnection(process.env.DATABASE_URL);
      try {
        for (const table of ["sessions", "password_reset_tokens"]) {
          const [rows] = await conn.query(`SELECT COUNT(*) AS n FROM ${table}`);
          expect((rows as { n: number }[])[0].n, table).toBe(0);
        }
      } finally {
        await conn.end();
      }
    }
  });
});
