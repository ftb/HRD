import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { BASE, Client, PASSWORD, USERS, loginAs, reseed } from "./helpers";
import { cleanupExpired } from "@/lib/maintenance";

const DATABASE_URL = process.env.DATABASE_URL;

describe("response headers", () => {
  it("pages carry a Content-Security-Policy with a fresh nonce, and the scripts Next.js emits use it", async () => {
    const get = async () => {
      const res = await fetch(`${BASE}/login`);
      return { res, html: await res.text() };
    };
    const a = await get();
    const b = await get();
    const csp = a.res.headers.get("content-security-policy")!;
    const nonce = /'nonce-([^']+)'/.exec(csp)![1];
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    const scriptSrc = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src"))!;
    expect(scriptSrc).not.toContain("'unsafe-inline'"); // an injected inline script cannot run
    expect(a.html).toContain(`nonce="${nonce}"`);
    const nonceB = /'nonce-([^']+)'/.exec(b.res.headers.get("content-security-policy")!)![1];
    expect(nonceB).not.toBe(nonce);
  });

  it("every response has the fixed security headers and does not announce the framework", async () => {
    for (const path of ["/login", "/api/health", "/api/auth/me"]) {
      const res = await fetch(`${BASE}${path}`);
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("x-frame-options"), path).toBe("DENY");
      expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy"), path).toContain("camera=()");
      expect(res.headers.get("x-powered-by"), path).toBeNull();
      await res.arrayBuffer();
    }
  });

  it("API responses are never cached by browsers or shared caches", async () => {
    for (const path of ["/api/health", "/api/auth/me", "/api/employees"]) {
      const res = await fetch(`${BASE}${path}`);
      expect(res.headers.get("cache-control"), path).toContain("no-store");
      await res.arrayBuffer();
    }
  });

  it("the public health check does not reveal anything about the database", async () => {
    const res = await fetch(`${BASE}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("cross-site writes are refused", () => {
  const EVIL = "https://evil.example";
  let admin: Client;
  beforeAll(async () => {
    await reseed();
    admin = await loginAs(USERS.admin);
  });

  it("a login from another site gets no session", async () => {
    const c = new Client();
    c.setHeader("origin", EVIL);
    const res = await c.post("/api/auth/login", { email: USERS.admin, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/cross-site/i);
    expect((await c.get("/api/auth/me")).status).toBe(401);
  });

  it("a signed-in person's cookie does not let another site change or delete anything", async () => {
    const before = (await admin.get("/api/employees")).body.length;
    const evil = new Client();
    evil.setCookie("hrd_session", admin.cookie("hrd_session")!);
    evil.setHeader("origin", EVIL);

    const create = await evil.post("/api/employees", { name: "Mallory", email: "mallory@evil.example", departmentId: 1, title: "x" });
    expect(create.status).toBe(403);
    const me = (await admin.get("/api/auth/me")).body;
    expect((await evil.patch(`/api/employees/${me.id}`, { title: "Hacked" })).status).toBe(403);
    expect((await evil.delete(`/api/employees/${me.id}`)).status).toBe(403);
    expect((await evil.delete("/api/auth/sessions")).status).toBe(403);

    expect((await admin.get("/api/employees")).body.length).toBe(before);
    expect((await admin.get("/api/auth/me")).body.title).not.toBe("Hacked");
  });

  it("a browser that says the request is cross-site is refused even without an Origin header", async () => {
    const c = new Client();
    c.setHeader("sec-fetch-site", "cross-site");
    expect((await c.post("/api/auth/login", { email: USERS.admin, password: PASSWORD })).status).toBe(403);
    const same = new Client();
    same.setHeader("sec-fetch-site", "same-origin");
    expect((await same.post("/api/auth/login", { email: USERS.admin, password: PASSWORD })).status).toBe(200);
  });

  it("the site's own origin works, and reads from anywhere are not affected", async () => {
    const c = new Client();
    c.setHeader("origin", BASE);
    expect((await c.post("/api/auth/login", { email: USERS.hr, password: PASSWORD })).status).toBe(200);

    const reader = new Client();
    reader.setCookie("hrd_session", admin.cookie("hrd_session")!);
    reader.setHeader("origin", EVIL);
    expect((await reader.get("/api/auth/me")).status).toBe(200);
  });

  it("clients that are not browsers (no Origin, no Sec-Fetch-Site) keep working", async () => {
    const c = new Client();
    expect((await c.post("/api/auth/login", { email: USERS.alex, password: PASSWORD })).status).toBe(200);
  });
});

describe.skipIf(!DATABASE_URL)("cleanup of expired rows", () => {
  let conn: mysql.Connection;
  const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
  const HOUR = 3600_000;
  const count = async (sql: string) => ((await conn.query(sql))[0] as any[])[0].n as number;

  beforeAll(async () => {
    await reseed();
    conn = await mysql.createConnection({ uri: DATABASE_URL!, timezone: "Z" });
  });
  afterAll(async () => {
    await conn?.end();
  });

  it("removes expired sessions, reset links and old login counters, and keeps everything still in force", async () => {
    await conn.query("DELETE FROM sessions");
    await conn.query("DELETE FROM password_reset_tokens");
    await conn.query("DELETE FROM login_throttle");
    await conn.query("DELETE FROM notifications");
    await conn.query("DELETE FROM ai_summaries");
    const ins = (table: string, cols: string, rows: unknown[][]) =>
      conn.query(`INSERT INTO ${table} (${cols}) VALUES ?`, [rows]);

    await ins("sessions", "token_hash, employee_id, last_seen_at, expires_at", [
      ["s-expired", 1, NOW - 9 * HOUR, NOW - HOUR],
      ["s-active", 1, NOW, NOW + HOUR],
    ]);
    await ins("password_reset_tokens", "employee_id, token_hash, expires_at", [
      [1, "t-expired", NOW - 1],
      [1, "t-valid", NOW + HOUR],
    ]);
    await ins("login_throttle", "`key`, attempts, first_attempt_at, locked_until", [
      ["k-old-window", 2, NOW - 2 * HOUR, null], // window over: acts as absent
      ["k-recent", 2, NOW - HOUR / 2, null], // counting
      ["k-lock-ended", 3, NOW - 3 * HOUR, NOW - HOUR], // lock over
      ["k-locked", 3, NOW - HOUR / 2, NOW + HOUR / 2], // still locked
    ]);

    // Notifications: a read one is kept 90 days, any one a year.
    const DAY = 24 * HOUR;
    await ins("notifications", "employee_id, kind, dedupe_key, created_at, read_at", [
      [1, "plan_started", "n-read-old", new Date(NOW - 120 * DAY), new Date(NOW - 100 * DAY)], // read long ago: goes
      [1, "plan_started", "n-read-recent", new Date(NOW - 120 * DAY), new Date(NOW - 10 * DAY)], // read lately: stays
      [1, "plan_started", "n-unread-recent", new Date(NOW - 30 * DAY), null], // unread: stays
      [1, "plan_started", "n-unread-ancient", new Date(NOW - 400 * DAY), null], // over a year: goes
    ]);
    // AI summaries are kept 30 days.
    await ins("ai_summaries", "kind, subject_id, language, input_hash, text, provider, model, created_at", [
      ["plan", 1, "it", "h-old", "vecchio", "anthropic", "m", new Date(NOW - 40 * DAY)], // goes
      ["plan", 1, "it", "h-new", "recente", "anthropic", "m", new Date(NOW - 5 * DAY)], // stays
    ]);

    // Webhook deliveries are kept 30 days, whatever their status.
    await conn.query("INSERT INTO webhooks (name, kind, url, events) VALUES ('w-cleanup', 'teams', 'https://example.com/hook', 'plan.started')");
    const [[hook]] = (await conn.query("SELECT id FROM webhooks WHERE name = 'w-cleanup'")) as any[];
    await ins("webhook_deliveries", "webhook_id, event_key, event_type, payload, status, next_attempt_at, created_at", [
      [hook.id, "d-old", "plan.started", "{}", "sent", NOW, new Date(NOW - 40 * DAY)], // goes
      [hook.id, "d-new", "plan.started", "{}", "pending", NOW, new Date(NOW - 5 * DAY)], // stays
    ]);

    const r = await cleanupExpired(NOW);
    expect(r).toEqual({ sessions: 1, resetTokens: 1, throttle: 2, notifications: 2, aiSummaries: 1, webhookDeliveries: 1 });
    expect(await count("SELECT COUNT(*) AS n FROM webhook_deliveries WHERE event_key = 'd-new'")).toBe(1);
    await conn.query("DELETE FROM webhooks WHERE name = 'w-cleanup'");
    expect(await count("SELECT COUNT(*) AS n FROM ai_summaries WHERE input_hash = 'h-new'")).toBe(1);
    const kept = ((await conn.query("SELECT dedupe_key FROM notifications ORDER BY dedupe_key"))[0] as any[]).map((x) => x.dedupe_key);
    expect(kept).toEqual(["n-read-recent", "n-unread-recent"]);
    expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = 's-active'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = 's-expired'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM password_reset_tokens WHERE token_hash = 't-valid'")).toBe(1);
    const left = ((await conn.query("SELECT `key` FROM login_throttle ORDER BY `key`"))[0] as any[]).map((x) => x.key);
    expect(left).toEqual(["k-locked", "k-recent"]);

    // nothing left to do the second time
    expect(await cleanupExpired(NOW)).toEqual({ sessions: 0, resetTokens: 0, throttle: 0, notifications: 0, aiSummaries: 0, webhookDeliveries: 0 });
  });

  it("works through more rows than one batch", async () => {
    await conn.query("DELETE FROM sessions");
    await conn.query(
      "INSERT INTO sessions (token_hash, employee_id, last_seen_at, expires_at) SELECT SHA2(CONCAT('bulk', seq), 256), 1, 0, 1 FROM seq_1_to_5003"
    );
    expect((await cleanupExpired(NOW)).sessions).toBe(5003);
    expect(await count("SELECT COUNT(*) AS n FROM sessions")).toBe(0);
  });

  it("only one instance cleans at a time: the others skip", async () => {
    const other = await mysql.createConnection({ uri: DATABASE_URL!, timezone: "Z" });
    try {
      await other.query("SELECT GET_LOCK('hrd_maintenance', 0)");
      expect(await cleanupExpired(NOW)).toMatchObject({ skipped: "locked" });
      await other.query("SELECT RELEASE_LOCK('hrd_maintenance')");
      expect((await cleanupExpired(NOW)).skipped).toBeUndefined();
    } finally {
      await other.end();
    }
  });

  it("people who are signed in are not signed out by it", async () => {
    const c = await loginAs(USERS.alex);
    await cleanupExpired(Date.now());
    expect((await c.get("/api/auth/me")).status).toBe(200);
  });
});
