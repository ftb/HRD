import { describe, expect, it } from "vitest";
import { BASE, Client, USERS, loginAs } from "./helpers";

// Metrics are on only when the app was started with METRICS_TOKEN; the same value goes to the tests as TEST_METRICS_TOKEN.
const METRICS_TOKEN = process.env.TEST_METRICS_TOKEN;

describe("health", () => {
  it("liveness answers without the database, readiness checks it", async () => {
    const c = new Client();
    expect((await c.get("/api/health/live")).body).toEqual({ ok: true });
    expect((await c.get("/api/health")).body).toEqual({ ok: true });
  });
});

describe("request id", () => {
  it("every API answer carries one, pages too", async () => {
    const c = new Client();
    const api = await c.get("/api/health/live");
    expect(api.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    const page = await fetch(`${BASE}/login`);
    expect(page.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps a plain one from the load balancer and replaces one that could forge a log line", async () => {
    const keep = await fetch(`${BASE}/api/health/live`, { headers: { "x-request-id": "lb-1234567890" } });
    expect(keep.headers.get("x-request-id")).toBe("lb-1234567890");
    const bad = await fetch(`${BASE}/api/health/live`, { headers: { "x-request-id": '","level":"error' } });
    expect(bad.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("is there on a refused cross-site write too", async () => {
    const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(403);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
});

describe("metrics", () => {
  it("is invisible (404) unless a token is configured, and needs it when it is", async () => {
    const res = await fetch(`${BASE}/api/metrics`);
    expect(res.status).toBe(METRICS_TOKEN ? 401 : 404);
    if (METRICS_TOKEN) {
      expect((await fetch(`${BASE}/api/metrics`, { headers: { authorization: "Bearer wrong-token-wrong-token-wrong-token-12" } })).status).toBe(401);
      // A signed-in administrator is not enough: it is for the scraper, not for browsers.
      const admin = await loginAs(USERS.admin);
      expect((await admin.get("/api/metrics")).status).toBe(401);
    }
  });

  it.skipIf(!METRICS_TOKEN)("serves the Prometheus text format with the instance, database and shared figures", async () => {
    const res = await fetch(`${BASE}/api/metrics`, { headers: { authorization: `Bearer ${METRICS_TOKEN}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    const text = await res.text();
    for (const name of ["hrd_up 1", "hrd_db_up 1", "hrd_process_uptime_seconds", "hrd_nodejs_heap_used_bytes", "hrd_sessions_active", 'hrd_employees{state="active"}', "hrd_db_pool_connections"]) {
      expect(text).toContain(name);
    }
    // Nothing personal in it.
    expect(text).not.toMatch(/@|password/i);
  });
});
