import { beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { Client, PASSWORD, USERS, loginAs, reseed } from "./helpers";

// Every file starts from the demo data, whatever the previous file changed (passwords, roles).
beforeAll(reseed);

/** No password or hash anywhere in the answer (the mustChangePassword flag is a boolean, not a secret). */
function expectNoPassword(body: unknown) {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/"password"/i);
  expect(text).not.toContain("scrypt$");
}

describe("login", () => {
  it("signs in with valid credentials and never returns the password", async () => {
    const c = new Client();
    const res = await c.login(USERS.alex);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(USERS.alex);
    expect(res.body.user.role).toBe("employee");
    expectNoPassword(res.body);
  });

  it("is case-insensitive on the email", async () => {
    expect((await new Client().login(USERS.alex.toUpperCase())).status).toBe(200);
  });

  it("rejects a wrong password", async () => {
    const res = await new Client().login(USERS.admin, "definitely-wrong");
    expect(res.status).toBe(401);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrongPassword = await new Client().login(USERS.admin, "definitely-wrong");
    const unknownEmail = await new Client().login("nobody@company.internal", PASSWORD);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("requires both fields", async () => {
    expect((await new Client().post("/api/auth/login", { email: USERS.admin })).status).toBe(400);
    expect((await new Client().post("/api/auth/login", { password: PASSWORD })).status).toBe(400);
    expect((await new Client().post("/api/auth/login", {})).status).toBe(400);
  });

  it("does not accept a password sent as a non-string (type confusion)", async () => {
    expect((await new Client().post("/api/auth/login", { email: USERS.admin, password: { $ne: "" } })).status).toBe(400);
    expect((await new Client().post("/api/auth/login", { email: USERS.admin, password: true })).status).toBe(400);
  });

  it("sets an HttpOnly session cookie", async () => {
    const res = await fetch(`${process.env.TEST_BASE_URL ?? "http://localhost:3000"}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: USERS.alex, password: PASSWORD }),
    });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("hrd_session="));
    expect(cookie).toBeDefined();
    expect(cookie!.toLowerCase()).toContain("httponly");
  });
});

describe("session", () => {
  it("/me returns the signed-in user", async () => {
    const c = await loginAs(USERS.sarah);
    const res = await c.get("/api/auth/me");
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(USERS.sarah);
    expect(res.body.user.role).toBe("manager");
    expectNoPassword(res.body);
  });

  it("/me is 401 without a session", async () => {
    expect((await new Client().get("/api/auth/me")).status).toBe(401);
  });

  it("logout ends the session", async () => {
    const c = await loginAs(USERS.alex);
    expect((await c.post("/api/auth/logout")).status).toBe(200);
    expect((await c.get("/api/auth/me")).status).toBe(401);
  });

  it("rejects a forged or garbage cookie", async () => {
    const c = new Client();
    c.setCookie("hrd_session", "eyJ1aWQiOjEwLCJyb2xlIjoiYWRtaW5pc3RyYXRvciIsImV4cCI6OTk5OTk5OTk5OX0.forged");
    expect((await c.get("/api/auth/me")).status).toBe(401);
    expect((await c.get("/api/employees")).status).toBe(401);
    c.setCookie("hrd_session", "garbage");
    expect((await c.get("/api/plans")).status).toBe(401);
  });

  it("ignores a role sent by the client", async () => {
    const c = await loginAs(USERS.alex);
    const res = await c.request("POST", "/api/departments", { name: "Hax", code: "HAX", role: "administrator" });
    expect(res.status).toBe(403);
  });
});

// The cookie only proves identity: the role is read from the database on every request.
// This needs direct DB access, so it runs only when DATABASE_URL is given to the test process.
describe.skipIf(!process.env.DATABASE_URL)("role comes from the database, not the cookie", () => {
  it("a demoted user loses access at once, and a deleted user is signed out", async () => {
    await reseed();
    const conn = await mysql.createConnection(process.env.DATABASE_URL!);
    try {
      const hr = await loginAs(USERS.hr);
      expect((await hr.get("/api/plans")).body.length).toBeGreaterThan(1);

      await conn.query("UPDATE employees SET role = 'employee' WHERE email = ?", [USERS.hr]);
      const asEmployee = await hr.get("/api/plans");
      expect(asEmployee.status).toBe(200);
      expect(asEmployee.body.every((p: any) => p.employeeName.startsWith("Elena"))).toBe(true);
      expect((await hr.post("/api/departments", { name: "X", code: "XX" })).status).toBe(403);

      await conn.query("SET FOREIGN_KEY_CHECKS = 0");
      await conn.query("DELETE FROM employees WHERE email = ?", [USERS.hr]);
      await conn.query("SET FOREIGN_KEY_CHECKS = 1");
      expect((await hr.get("/api/plans")).status).toBe(401);
    } finally {
      await conn.end();
      await reseed();
    }
  });
});
