import { beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { Client, PASSWORD, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

// Three failed sign-ins lock the account for one hour. Each test uses its own account so that
// locking one does not affect the others (the seed, run first, also clears all locks).

const WRONG = "definitely-not-the-password";
const wrong = (c: Client, email: string) => c.login(email, WRONG);

beforeAll(reseed);

describe("sign-in lock after three failed attempts", () => {
  it("answers 401 twice, then locks on the third failure", async () => {
    const c = new Client();
    expect((await wrong(c, USERS.david)).status).toBe(401);
    expect((await wrong(c, USERS.david)).status).toBe(401);
    const third = await wrong(c, USERS.david);
    expect(third.status).toBe(429);
    expect(third.body.locked).toBe(true);
    expect(third.body.retryAfterSeconds).toBeGreaterThan(3500);
    expect(third.body.retryAfterSeconds).toBeLessThanOrEqual(3600);
  });

  it("refuses even the correct password while locked, with Retry-After of about an hour", async () => {
    const c = new Client();
    const res = await c.login(USERS.david, PASSWORD);
    expect(res.status).toBe(429);
    expect(res.body.user).toBeUndefined();
    expect((await c.get("/api/auth/me")).status).toBe(401);

    const raw = await fetch(`${process.env.TEST_BASE_URL ?? "http://localhost:3000"}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: USERS.david, password: PASSWORD }),
    });
    const retryAfter = Number(raw.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(3500);
    expect(retryAfter).toBeLessThanOrEqual(3600);
  });

  it("does not lock other accounts", async () => {
    expect((await new Client().login(USERS.priya)).status).toBe(200);
  });

  it("a successful sign-in resets the count", async () => {
    const c = new Client();
    expect((await wrong(c, USERS.priya)).status).toBe(401);
    expect((await wrong(c, USERS.priya)).status).toBe(401);
    expect((await c.login(USERS.priya)).status).toBe(200);
    expect((await wrong(c, USERS.priya)).status).toBe(401);
    expect((await wrong(c, USERS.priya)).status).toBe(401);
    expect((await c.login(USERS.priya)).status).toBe(200);
  });

  it("treats an email in any spelling as the same account", async () => {
    const c = new Client();
    expect((await wrong(c, USERS.alex)).status).toBe(401);
    expect((await wrong(c, USERS.alex.toUpperCase())).status).toBe(401);
    expect((await wrong(c, ` ${USERS.alex} `)).status).toBe(429);
    expect((await c.login(USERS.alex)).status).toBe(429);
  });

  it("locks unknown emails the same way, so the answer does not reveal which accounts exist", async () => {
    const c = new Client();
    const email = "nobody.here@company.internal";
    expect((await wrong(c, email)).status).toBe(401);
    expect((await wrong(c, email)).status).toBe(401);
    expect((await wrong(c, email)).status).toBe(429);
  });

  it("parallel guesses cannot get more than three checks", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => wrong(new Client(), USERS.marcus)));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401).length).toBe(2);
    expect(statuses.filter((s) => s === 429).length).toBe(10);
    expect((await new Client().login(USERS.marcus)).status).toBe(429);
  });

  it("parallel correct sign-ins of one account are not mistaken for guessing", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => new Client().login(USERS.sarah)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
  });
});

describe("lifting the lock", () => {
  it("lets the account in again once the hour has passed", async () => {
    // davids lock is still active here; move its end into the past directly in the database
    if (!process.env.DATABASE_URL) return;
    const conn = await mysql.createConnection(process.env.DATABASE_URL);
    try {
      await conn.query("UPDATE login_throttle SET locked_until = ? WHERE locked_until IS NOT NULL", [Date.now() - 1000]);
    } finally {
      await conn.end();
    }
    const c = new Client();
    expect((await c.login(USERS.david)).status).toBe(200);
  });

  it("a password reset by HR lifts the lock at once", async () => {
    const c = new Client();
    await wrong(c, USERS.alex);
    await wrong(c, USERS.alex);
    expect((await wrong(c, USERS.alex)).status).toBe(429);

    const hr = await loginAs(USERS.hr);
    const alexId = await employeeIdByEmail(hr, USERS.alex);
    const reset = await hr.post(`/api/employees/${alexId}/reset-password`);
    expect(reset.status).toBe(200);

    expect((await c.login(USERS.alex, reset.body.temporaryPassword)).status).toBe(200);
  });

  it("records failures and the lock in the audit log, without any password", async () => {
    const admin = await loginAs(USERS.admin);
    const { body } = await admin.get("/api/admin/audit?limit=200");
    const actions = body.entries.map((e: any) => e.action);
    expect(actions).toContain("login.failed");
    expect(actions).toContain("login.locked");
    expect(JSON.stringify(body)).not.toContain(WRONG);
    expect(JSON.stringify(body)).not.toMatch(/scrypt/);
  });
});
