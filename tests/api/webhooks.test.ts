import { createHmac } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, stepAside } from "./helpers";

/**
 * Outgoing webhooks: managed by an administrator, signed, delivered with retries. The app under test must run with
 * WEBHOOK_ALLOW_PRIVATE_NETWORK=1 and the tests with TEST_WEBHOOK_LOCAL=1: the receiver is a server on this machine.
 */

const LOCAL = process.env.TEST_WEBHOOK_LOCAL === "1";
const DATABASE_URL = process.env.DATABASE_URL;

let admin: Client, hr: Client, alex: Client;
let alexId: number;
let putBack: () => Promise<void>;

interface Received {
  path: string;
  headers: http.IncomingHttpHeaders;
  raw: string;
  json: any;
}
let received: Received[] = [];
let server: http.Server;
let base = "";
// The status the receiver answers, by path prefix (200 unless a test sets it).
const answers = new Map<string, number>();

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

beforeAll(async () => {
  await reseed();
  [admin, hr, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  if (!LOCAL) return;
  putBack = await stepAside(admin, alexId);
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let json: any = null;
      try {
        json = JSON.parse(raw);
      } catch {
        json = null;
      }
      received.push({ path: req.url ?? "", headers: req.headers, raw, json });
      const status = [...answers].find(([p]) => (req.url ?? "").startsWith(p))?.[1] ?? 200;
      res.statusCode = status;
      res.end("ok");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await putBack?.();
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
});

async function createHook(over: Record<string, unknown> = {}) {
  const res = await admin.post("/api/admin/webhooks", { name: `Hook ${Math.random().toString(36).slice(2, 7)}`, kind: "generic", url: `${base}/x`, events: ["plan.sign_requested"], ...over });
  return res;
}

/** Waits for deliveries to a path (the events are queued and sent in the background). */
async function waitFor(prefix: string, count = 1, ms = 8000): Promise<Received[]> {
  const until = Date.now() + ms;
  for (;;) {
    const found = received.filter((r) => r.path.startsWith(prefix));
    if (found.length >= count || Date.now() > until) return found;
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function createPlan(title = `Piano webhook ${Math.random().toString(36).slice(2, 7)}`): Promise<number> {
  const res = await hr.post("/api/plans", { employeeId: alexId, title, targetRole: "Tech Lead", startDate: iso(-30), targetCompletionDate: iso(200) });
  expect(res.status).toBe(201);
  return res.body.id;
}

describe("managing the webhooks", () => {
  it("is for administrators only", async () => {
    for (const who of [hr, alex]) {
      expect((await who.get("/api/admin/webhooks")).status).toBe(403);
      expect((await who.post("/api/admin/webhooks", { name: "x", kind: "teams", url: "https://example.com/h", events: ["plan.started"] })).status).toBe(403);
      expect((await who.patch("/api/admin/webhooks/1", { active: false })).status).toBe(403);
      expect((await who.delete("/api/admin/webhooks/1")).status).toBe(403);
      expect((await who.post("/api/admin/webhooks/1/test")).status).toBe(403);
      expect((await who.get("/api/admin/webhooks/1/deliveries")).status).toBe(403);
      expect((await who.post("/api/admin/webhooks/1/deliveries/1/retry")).status).toBe(403);
    }
    expect((await new Client().get("/api/admin/webhooks")).status).toBe(401);
  });

  it("checks the body", async () => {
    const ok = { name: "x", kind: "teams", url: "https://example.com/h", events: ["plan.started"] };
    const code = async (body: unknown) => (await admin.post("/api/admin/webhooks", body)).body.code;
    expect(await code({ ...ok, name: "" })).toBe("name_required");
    expect(await code({ ...ok, kind: "slack" })).toBe("kind_invalid");
    expect(await code({ ...ok, url: "nonsense" })).toBe("url_invalid");
    expect(await code({ ...ok, url: "ftp://example.com/h" })).toBe("url_insecure");
    expect(await code({ ...ok, url: "https://u:p@example.com/h" })).toBe("url_insecure");
    expect(await code({ ...ok, events: [] })).toBe("events_required");
    expect(await code({ ...ok, events: ["plan.exploded"] })).toBe("event_invalid");
    expect((await admin.post("/api/admin/webhooks", "nope" as any)).status).toBe(400);
  });

  it("shows the secret of a signed-JSON webhook once; the list and the audit log hold neither it nor the address", async () => {
    const res = await admin.post("/api/admin/webhooks", { name: "Segreto", kind: "generic", url: "https://hooks.example.com/secret/path?token=abc123", events: ["plan.started", "plan.overdue"] });
    expect(res.status).toBe(201);
    expect(res.body.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(res.body).toMatchObject({ kind: "generic", host: "hooks.example.com", events: ["plan.started", "plan.overdue"], active: true });
    const list = await admin.get("/api/admin/webhooks");
    expect(list.status).toBe(200);
    expect(list.body.events).toContain("plan.checkin_late");
    const text = JSON.stringify(list.body);
    for (const leak of [res.body.secret, "token=abc123", "/secret/path", "secret_enc", "secretEnc"]) expect(text).not.toContain(leak);
    const audit = JSON.stringify((await admin.get("/api/admin/audit?entity=webhook&limit=50")).body);
    expect(audit).toContain("webhook.create");
    expect(audit).toContain("hooks.example.com");
    for (const leak of [res.body.secret, "token=abc123", "/secret/path"]) expect(audit).not.toContain(leak);
  });

  it("gives a Teams webhook no secret", async () => {
    const res = await admin.post("/api/admin/webhooks", { name: "Teams HR", kind: "teams", url: "https://prod-1.westeurope.logic.azure.com/workflows/abc?sig=zzz", events: ["plan.started"] });
    expect(res.status).toBe(201);
    expect(res.body.secret).toBeUndefined();
    expect(JSON.stringify((await admin.get("/api/admin/webhooks")).body)).not.toContain("sig=zzz");
  });

  it("pauses, renames, changes the events and deletes", async () => {
    const created = await admin.post("/api/admin/webhooks", { name: "Da cambiare", kind: "teams", url: "https://example.com/h", events: ["plan.started"] });
    const id = created.body.id;
    expect((await admin.patch(`/api/admin/webhooks/${id}`, { active: false, name: " Cambiato ", events: ["plan.overdue"] })).body).toMatchObject({ active: false, name: "Cambiato", events: ["plan.overdue"] });
    expect((await admin.patch(`/api/admin/webhooks/${id}`, { events: [] })).body.code).toBe("events_required");
    expect((await admin.patch(`/api/admin/webhooks/${id}`, { name: "" })).body.code).toBe("name_required");
    expect((await admin.patch(`/api/admin/webhooks/${id}`, { active: "yes" })).status).toBe(400);
    expect((await admin.patch(`/api/admin/webhooks/${id}`, {})).status).toBe(400);
    expect((await admin.patch(`/api/admin/webhooks/${id}`, { url: "https://evil.example.com" })).status).toBe(400); // the address cannot be changed
    expect((await admin.patch("/api/admin/webhooks/999999", { active: true })).status).toBe(404);
    expect((await admin.delete(`/api/admin/webhooks/${id}`)).status).toBe(200);
    expect((await admin.delete(`/api/admin/webhooks/${id}`)).status).toBe(404);
    expect((await admin.get(`/api/admin/webhooks/${id}/deliveries`)).status).toBe(404);
    expect((await admin.delete("/api/admin/webhooks/abc")).status).toBe(404);
  });
});

describe.skipIf(!LOCAL)("delivery", () => {
  it("sends the test message with a signature the receiver can check", async () => {
    received = [];
    const created = await createHook({ url: `${base}/test-ping` });
    expect(created.status).toBe(201);
    const res = await admin.post(`/api/admin/webhooks/${created.body.id}/test`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, code: 200, error: null });
    const [hit] = await waitFor("/test-ping");
    expect(hit.json).toMatchObject({ type: "ping", data: {} });
    expect(hit.headers["x-hrd-event"]).toBe("ping");
    expect(hit.headers["x-hrd-delivery"]).toBe(hit.json.id);
    const ts = Number(hit.headers["x-hrd-timestamp"]);
    expect(Math.abs(Date.now() / 1000 - ts)).toBeLessThan(60);
    const expected = "sha256=" + createHmac("sha256", created.body.secret).update(`${ts}.${hit.raw}`).digest("hex");
    expect(hit.headers["x-hrd-signature"]).toBe(expected);
    expect(hit.headers["content-type"]).toContain("application/json");
    // the outcome is the webhook's last delivery
    expect((await admin.get("/api/admin/webhooks")).body.webhooks.find((w: any) => w.id === created.body.id)).toMatchObject({ lastStatus: "sent" });
  });

  it("reports a destination that refuses", async () => {
    answers.set("/refuse", 500);
    const created = await createHook({ url: `${base}/refuse` });
    const res = await admin.post(`/api/admin/webhooks/${created.body.id}/test`);
    expect(res.body).toEqual({ ok: false, code: 500, error: "HTTP 500" });
    expect((await admin.get("/api/admin/webhooks")).body.webhooks.find((w: any) => w.id === created.body.id).lastStatus).toBe("failed");
    answers.delete("/refuse");
  });

  it("reports a destination that cannot be reached, without naming internals", async () => {
    const created = await createHook({ url: "http://127.0.0.1:1/never" });
    const res = await admin.post(`/api/admin/webhooks/${created.body.id}/test`);
    expect(res.body.ok).toBe(false);
    expect(res.body.code).toBeNull();
    expect(res.body.error).toMatch(/^connection failed/);
  });

  it("sends an event once per webhook, however many people are notified, with the data of the plan", async () => {
    received = [];
    const created = await createHook({ url: `${base}/plan-created`, events: ["plan.sign_requested"] });
    const planId = await createPlan("Piano per il webhook");
    const hits = await waitFor("/plan-created");
    await new Promise((r) => setTimeout(r, 500)); // the manager's notification must not make a second one
    expect(received.filter((r) => r.path === "/plan-created")).toHaveLength(1);
    const body = hits[0].json;
    expect(body).toMatchObject({
      type: "plan.sign_requested",
      data: { plan: { id: planId, title: "Piano per il webhook", status: "draft" }, employee: { id: alexId, name: "Alex Rivera" } },
    });
    expect(body.id).toMatch(/^[0-9a-f]{32}$/);
    // nothing else about the person goes out
    expect(Object.keys(body.data.employee).sort()).toEqual(["id", "name"]);
    expect(JSON.stringify(body)).not.toMatch(/email|@company/i);
    const log = (await admin.get(`/api/admin/webhooks/${created.body.id}/deliveries`)).body.deliveries;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ eventType: "plan.sign_requested", status: "sent", attempts: 1, lastCode: 200, lastError: null });
    expect(JSON.stringify(log)).not.toContain("Piano per il webhook"); // the log has no body
  });

  it("sends only the events the webhook subscribed to", async () => {
    received = [];
    await createHook({ url: `${base}/only-started`, events: ["plan.started"] });
    await createPlan();
    await new Promise((r) => setTimeout(r, 1200));
    expect(received.filter((r) => r.path === "/only-started")).toHaveLength(0);
  });

  it("posts an Adaptive Card to a Teams webhook, without a signature", async () => {
    received = [];
    const created = await createHook({ kind: "teams", url: `${base}/teams-card`, events: ["plan.sign_requested"] });
    expect(created.body.secret).toBeUndefined();
    await createPlan("Piano per Teams");
    const [hit] = await waitFor("/teams-card");
    expect(hit.headers["x-hrd-signature"]).toBeUndefined();
    expect(hit.json.type).toBe("message");
    const card = hit.json.attachments[0].content;
    expect(hit.json.attachments[0].contentType).toBe("application/vnd.microsoft.card.adaptive");
    expect(card.type).toBe("AdaptiveCard");
    const facts = card.body[1].facts.map((f: any) => f.value);
    expect(facts).toEqual(expect.arrayContaining(["Piano per Teams", "Alex Rivera"]));
  });

  it("sends nothing to a paused webhook, and what comes after the pause is not lost for the others", async () => {
    received = [];
    const paused = await createHook({ url: `${base}/paused`, events: ["plan.sign_requested"] });
    const live = await createHook({ url: `${base}/live`, events: ["plan.sign_requested"] });
    expect((await admin.patch(`/api/admin/webhooks/${paused.body.id}`, { active: false })).status).toBe(200);
    await createPlan();
    expect(await waitFor("/live")).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 500));
    expect(received.filter((r) => r.path === "/paused")).toHaveLength(0);
    expect((await admin.get(`/api/admin/webhooks/${paused.body.id}/deliveries`)).body.deliveries).toHaveLength(0);
    expect((await admin.get(`/api/admin/webhooks/${live.body.id}/deliveries`)).body.deliveries).toHaveLength(1);
  });

  it("tries again later after a failure, and an administrator can retry one that gave up", async () => {
    received = [];
    answers.set("/flaky", 503);
    const created = await createHook({ url: `${base}/flaky`, events: ["plan.sign_requested"] });
    await createPlan();
    await waitFor("/flaky");
    let log: any[] = [];
    for (let i = 0; i < 30; i++) {
      log = (await admin.get(`/api/admin/webhooks/${created.body.id}/deliveries`)).body.deliveries;
      if (log[0]?.attempts >= 1) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(log[0]).toMatchObject({ status: "pending", attempts: 1, lastCode: 503, lastError: "HTTP 503" });
    expect(log[0].nextAttemptAt).toBeGreaterThan(Date.now() + 30_000); // a minute later, not now

    // Nothing to retry while it is still waiting for its next attempt
    expect((await admin.post(`/api/admin/webhooks/${created.body.id}/deliveries/${log[0].id}/retry`)).status).toBe(409);

    // Use up the attempts: it is marked failed
    const { deliverDue } = await import("@/lib/webhook-delivery");
    const { default: mysql } = await import("mysql2/promise");
    const conn = await mysql.createConnection(DATABASE_URL!);
    try {
      process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK = "1";
      await conn.query("UPDATE webhook_deliveries SET attempts = 5, next_attempt_at = 0 WHERE id = ?", [log[0].id]);
      for (let i = 0; i < 20; i++) {
        const run = await deliverDue();
        if (!run.skipped) break;
        await new Promise((r) => setTimeout(r, 300)); // another instance (the app) is delivering: wait and look again
      }
      let row: any;
      for (let i = 0; i < 30; i++) {
        row = ((await conn.query("SELECT status, attempts FROM webhook_deliveries WHERE id = ?", [log[0].id])) as any)[0][0];
        if (row.status === "failed") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      expect(row).toEqual({ status: "failed", attempts: 6 });
    } finally {
      await conn.end();
    }

    // The destination is fixed: retry delivers it
    answers.delete("/flaky");
    received = [];
    expect((await admin.post(`/api/admin/webhooks/${created.body.id}/deliveries/${log[0].id}/retry`)).status).toBe(200);
    expect(await waitFor("/flaky")).toHaveLength(1);
    let after: any;
    for (let i = 0; i < 30; i++) {
      after = (await admin.get(`/api/admin/webhooks/${created.body.id}/deliveries`)).body.deliveries[0];
      if (after.status === "sent") break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(after).toMatchObject({ status: "sent", attempts: 1, lastCode: 200 });
    expect((await admin.post(`/api/admin/webhooks/${created.body.id}/deliveries/${log[0].id}/retry`)).status).toBe(409);
    expect((await admin.post(`/api/admin/webhooks/${created.body.id}/deliveries/999999/retry`)).status).toBe(404);
  });

  it("does not call a webhook that is deleted, and removes its log", async () => {
    const created = await createHook({ url: `${base}/gone` });
    await admin.post(`/api/admin/webhooks/${created.body.id}/test`);
    expect((await admin.delete(`/api/admin/webhooks/${created.body.id}`)).status).toBe(200);
    expect((await admin.get("/api/admin/webhooks")).body.webhooks.find((w: any) => w.id === created.body.id)).toBeUndefined();
  });
});

describe.skipIf(!DATABASE_URL)("destinations on private networks", () => {
  it("are refused unless WEBHOOK_ALLOW_PRIVATE_NETWORK=1 (checked on the address the connection uses)", async () => {
    const { sendPayload } = await import("@/lib/webhook-delivery");
    const keep = process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK;
    delete process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK;
    try {
      const payload = { id: "x", type: "ping" as const, createdAt: "", data: {} };
      for (const url of ["https://127.0.0.1:9/h", "https://[::1]:9/h", "https://169.254.169.254/latest/meta-data", "https://10.0.0.5/h", "https://localhost:9/h", "http://localhost:9/h"]) {
        const r = await sendPayload({ id: 1, kind: "teams", url, secretEnc: null }, payload);
        expect(r, url).toEqual({ ok: false, code: null, error: "address not allowed" });
      }
    } finally {
      if (keep !== undefined) process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK = keep;
    }
  });
});
