import { beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { Client, OUTBOX, PASSWORD, USERS, employeeIdByEmail, loginAs, mailsTo, reseed, tokenFromMail, waitForMails } from "./helpers";

// Temporary passwords must be replaced, recovery by email, and the per-IP limits.

let admin: Client, hr: Client;
let ids: { david: number; jordan: number; priya: number };

beforeAll(async () => {
  await reseed();
  [admin, hr] = await Promise.all([USERS.admin, USERS.hr].map(loginAs));
  ids = {
    david: await employeeIdByEmail(admin, USERS.david),
    jordan: await employeeIdByEmail(admin, USERS.jordan),
    priya: await employeeIdByEmail(admin, USERS.priya),
  };
});

describe("a temporary password must be replaced at the first sign-in", () => {
  it("until then nothing else works, but changing the password does", async () => {
    const reset = await hr.post(`/api/employees/${ids.david}/reset-password`);
    const temp: string = reset.body.temporaryPassword;

    const david = new Client();
    const login = await david.login(USERS.david, temp);
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(true);

    // the identity endpoint still answers, so the page can send the person to the right screen
    const me = await david.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.mustChangePassword).toBe(true);

    for (const path of ["/api/plans", "/api/employees/" + ids.david, "/api/admin/settings"]) {
      const res = await david.get(path);
      if (path === "/api/admin/settings") {
        // public data only, as for an anonymous caller
        expect(res.body.settingsMap.default_plan_period).toBeUndefined();
      } else {
        expect(res.status, path).toBe(403);
        expect(res.body.code).toBe("PASSWORD_CHANGE_REQUIRED");
      }
    }

    // profile edits other than the password are refused too, and so are other people's profiles
    expect((await david.patch(`/api/employees/${ids.david}`, { bio: "x" })).body.code).toBe("PASSWORD_CHANGE_REQUIRED");
    expect((await david.patch(`/api/employees/${ids.david}`, { bio: "x", password: "another-pass-123" })).status).toBe(403);
    expect((await david.patch(`/api/employees/${ids.priya}`, { password: "another-pass-123" })).status).toBe(403);

    // the same password, or one that is too short, is not accepted as the new one
    expect((await david.patch(`/api/employees/${ids.david}`, { password: temp })).status).toBe(400);
    expect((await david.patch(`/api/employees/${ids.david}`, { password: "short" })).status).toBe(400);

    const changed = await david.patch(`/api/employees/${ids.david}`, { password: "david-own-password-1" });
    expect(changed.status).toBe(200);
    expect(changed.body.mustChangePassword).toBe(false);
    expect(JSON.stringify(changed.body)).not.toContain("scrypt$");

    expect((await david.get("/api/plans")).status).toBe(200);
    expect((await david.get("/api/auth/me")).body.user.mustChangePassword).toBe(false);
    expect((await new Client().login(USERS.david, temp)).status).toBe(401);
    expect((await new Client().login(USERS.david, "david-own-password-1")).status).toBe(200);
  });

  it("a person someone else set a password for must choose their own, one who chose it themselves does not", async () => {
    // HR sets Jordan's password through the profile endpoint: temporary
    expect((await hr.patch(`/api/employees/${ids.jordan}`, { password: "set-by-hr-12345" })).status).toBe(200);
    const jordan = new Client();
    expect((await jordan.login(USERS.jordan, "set-by-hr-12345")).body.user.mustChangePassword).toBe(true);
    expect((await jordan.get("/api/plans")).status).toBe(403);
    expect((await jordan.patch(`/api/employees/${ids.jordan}`, { password: "jordan-own-pass-1" })).status).toBe(200);
    expect((await jordan.get("/api/plans")).status).toBe(200);
  });

  it("an employee created by HR starts with a temporary password", async () => {
    const email = `new.${Math.random().toString(36).slice(2)}@company.internal`;
    const created = await hr.post("/api/employees", { name: "New Person", email, title: "Analyst" });
    expect(created.status).toBe(201);
    expect(created.body.mustChangePassword).toBe(true);
    const fresh = new Client();
    expect((await fresh.login(email, created.body.temporaryPassword)).body.user.mustChangePassword).toBe(true);
    expect((await fresh.get("/api/plans")).status).toBe(403);
  });

  it("the demo accounts do not have to change anything", async () => {
    const res = await new Client().login(USERS.priya);
    expect(res.body.user.mustChangePassword).toBe(false);
  });
});

describe("sign-in limit per IP address", () => {
  const ipClient = (ip: string) => {
    const c = new Client();
    c.setHeader("x-forwarded-for", ip);
    return c;
  };

  it("blocks an address after 20 failed attempts across accounts, even for a correct password", async () => {
    const ip = "198.51.100.7";
    const attacker = ipClient(ip);
    // different accounts, so no single account reaches its own limit of 3
    for (let i = 0; i < 20; i++) {
      const res = await attacker.login(`nobody${i}@company.internal`, "wrong-password");
      expect(res.status, `attempt ${i + 1}`).toBe(i === 19 ? 429 : 401);
    }

    const blocked = await attacker.login(USERS.priya, PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body.locked).toBe(true);

    // another address, and the same account, are not affected
    expect((await ipClient("198.51.100.8").login(USERS.priya, PASSWORD)).status).toBe(200);
  }, 60_000);

  it("successful sign-ins do not count against the address", async () => {
    const office = ipClient("198.51.100.20");
    for (let i = 0; i < 25; i++) {
      expect((await office.login(USERS.priya, PASSWORD)).status).toBe(200);
    }
  }, 60_000);

  it("the address is read from the right end of X-Forwarded-For, so a forged left part changes nothing", async () => {
    const c = new Client();
    for (let i = 0; i < 20; i++) {
      c.setHeader("x-forwarded-for", `10.9.${i}.1, 198.51.100.30`); // left part forged, right part is the proxy's
      const res = await c.login(`ghost${i}@company.internal`, "wrong-password");
      expect(res.status).toBe(i === 19 ? 429 : 401);
    }
  }, 60_000);

  it("an unusable header means no address limit, not a shared bucket for everyone", async () => {
    const c = new Client();
    c.setHeader("x-forwarded-for", "not-an-ip");
    for (let i = 0; i < 22; i++) {
      expect((await c.login(`ghost${i}@company.internal`, "wrong-password")).status).toBe(401);
    }
  }, 60_000);

  it("records the block in the audit log with the address", async () => {
    const { body } = await admin.get("/api/admin/audit?action=login.ip_blocked");
    const entry = body.entries.find((r: any) => r.details?.ip === "198.51.100.7");
    expect(entry).toBeTruthy();
    expect(entry.details.failures).toBe(20);
  });
});

describe.skipIf(!OUTBOX)("password recovery by email", () => {
  const email: string = USERS.priya;
  const requestReset = (client = new Client(), address = email) => client.post("/api/auth/forgot-password", { email: address });

  /** Asks for a link and returns the token of the newest email (waits for exactly one more email to arrive). */
  const requestToken = async (address: string): Promise<string> => {
    const before = (await mailsTo(address)).length;
    expect((await requestReset(new Client(), address)).status).toBe(200);
    const mails = await waitForMails(address, before + 1);
    expect(mails.length).toBe(before + 1);
    return tokenFromMail(mails[mails.length - 1]);
  };

  it("answers the same for an address with no account and sends nothing", async () => {
    const known = await requestReset(new Client(), USERS.david);
    const unknown = await requestReset(new Client(), "nobody.here@company.internal");
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(await mailsTo("nobody.here@company.internal")).toHaveLength(0);
    expect((await requestReset(new Client(), "")).status).toBe(200);
  });

  it("sends a link that sets a new password once, then the old password and the link stop working", async () => {
    const token = await requestToken(email);
    const [mail] = await mailsTo(email);
    expect(mail.subject).toBeTruthy();
    expect(mail.text).toContain("/reset-password?token=");

    expect((await new Client().post("/api/auth/reset-password", { token, password: "short" })).status).toBe(400);
    expect((await new Client().post("/api/auth/reset-password", { token: "wrong-token", password: "a-new-password-1" })).status).toBe(400);

    const ok = await new Client().post("/api/auth/reset-password", { token, password: "recovered-pass-1" });
    expect(ok.status).toBe(200);

    expect((await new Client().login(email, PASSWORD)).status).toBe(401);
    const login = await new Client().login(email, "recovered-pass-1");
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(false);

    const again = await new Client().post("/api/auth/reset-password", { token, password: "another-pass-123" });
    expect(again.status).toBe(400);
    expect((await new Client().login(email, "another-pass-123")).status).toBe(401);
  });

  it("the database keeps only a hash of the token", async () => {
    if (!process.env.DATABASE_URL) return;
    const conn = await mysql.createConnection(process.env.DATABASE_URL);
    try {
      const token = await requestToken(USERS.david);
      const [rows] = await conn.query("SELECT token_hash FROM password_reset_tokens");
      for (const r of rows as { token_hash: string }[]) expect(r.token_hash).not.toBe(token);
      expect((rows as unknown[]).length).toBeGreaterThan(0);
    } finally {
      await conn.end();
    }
  });

  it("ends the sessions open with the old password", async () => {
    const who = USERS.marcus;
    const open = await loginAs(who);
    expect((await open.get("/api/auth/me")).status).toBe(200);
    const token = await requestToken(who);
    expect((await new Client().post("/api/auth/reset-password", { token, password: "marcus-recovered-1" })).status).toBe(200);
    expect((await open.get("/api/auth/me")).status).toBe(401);
  });

  it("a newer request replaces the link of the previous one", async () => {
    const who = USERS.jordan;
    const first = await requestToken(who);
    const second = await requestToken(who);
    expect(second).not.toBe(first);

    expect((await new Client().post("/api/auth/reset-password", { token: first, password: "first-link-pass-1" })).status).toBe(400);
    expect((await new Client().post("/api/auth/reset-password", { token: second, password: "second-link-pass-1" })).status).toBe(200);
  });

  it("lifts the sign-in lock of the account", async () => {
    const who = USERS.sarah;
    const c = new Client();
    for (let i = 0; i < 3; i++) await c.login(who, "wrong-password");
    expect((await c.login(who, PASSWORD)).status).toBe(429);

    const token = await requestToken(who);
    expect((await new Client().post("/api/auth/reset-password", { token, password: "unlocked-pass-12" })).status).toBe(200);
    expect((await new Client().login(who, "unlocked-pass-12")).status).toBe(200);
  });

  it.skipIf(!process.env.DATABASE_URL)("a link older than one hour is refused", async () => {
    const who = USERS.marcus;
    const token = await requestToken(who);
    const conn = await mysql.createConnection(process.env.DATABASE_URL!);
    try {
      await conn.query("UPDATE password_reset_tokens SET expires_at = ?", [Date.now() - 1000]);
    } finally {
      await conn.end();
    }
    expect((await new Client().post("/api/auth/reset-password", { token, password: "too-late-pass-12" })).status).toBe(400);
  });

  it("sends at most 3 emails per address per hour, still answering 200", async () => {
    const who = USERS.alex;
    for (let i = 0; i < 5; i++) expect((await requestReset(new Client(), who)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 800));
    expect(await mailsTo(who)).toHaveLength(3);
  });

  it("a recovery link also works for an account that must change its password", async () => {
    const who = USERS.david;
    await hr.post(`/api/employees/${ids.david}/reset-password`); // david is back to a temporary password
    const token = await requestToken(who);
    expect((await new Client().post("/api/auth/reset-password", { token, password: "david-recovered-1" })).status).toBe(200);
    const login = await new Client().login(who, "david-recovered-1");
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(false);
  });

  it("is written to the audit log, without the token", async () => {
    for (const action of ["password.reset_requested", "password.reset_by_email"]) {
      const { body } = await admin.get(`/api/admin/audit?action=${action}`);
      expect(body.entries.length, action).toBeGreaterThan(0);
      expect(JSON.stringify(body)).not.toMatch(/token/i);
    }
  });
});
