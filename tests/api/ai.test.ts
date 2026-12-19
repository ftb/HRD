import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, setModules } from "./helpers";

/**
 * AI summaries. Without a provider in the app's environment the switch and the "not configured" answer are tested; with
 * TEST_AI=1 the app must be started with AI_PROVIDER=openai_compatible, AI_OPENAI_URL=http://127.0.0.1:4199/v1/chat/completions,
 * AI_OPENAI_API_KEY=test-key and AI_OPENAI_MODEL=mock, and a mock provider in this file answers it.
 */

const LIVE = process.env.TEST_AI === "1";
let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client, priya: Client, david: Client;
let alexId: number;
const received: { auth: string | undefined; body: any }[] = [];
let server: http.Server | undefined;

const enable = (on = true) => admin.patch("/api/admin/settings", { key: "ai_enabled", value: String(on) });
const summary = (who: Client, kind: string, subjectId: number) => who.post("/api/ai/summaries", { kind, subjectId });

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex, priya, david] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya, USERS.david].map(loginAs));
  await setModules(admin, { oneToOne: true, recognitions: true });
  alexId = await employeeIdByEmail(admin, USERS.alex);
  if (LIVE) {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        received.push({ auth: req.headers.authorization, body: JSON.parse(raw) });
        if (raw.includes("FAILPLEASE")) {
          res.writeHead(500).end(JSON.stringify({ error: "boom test-key" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: "Sintesi di prova" } }] }));
      });
    });
    await new Promise<void>((ok) => server!.listen(4199, "127.0.0.1", ok));
  }
});
afterAll(async () => {
  await new Promise((ok) => (server ? server.close(ok) : ok(null)));
});

describe("the switch", () => {
  it("is off at first: nothing is sent, the buttons stay hidden", async () => {
    const status = (await alex.get("/api/ai/status")).body;
    expect(status).toEqual({ enabled: false, available: false });
    expect((await summary(alex, "path", alexId)).body.code).toBe("ai_disabled");
    expect((await summary(alex, "path", alexId)).status).toBe(403);
  });

  it("only an administrator flips it; HR can save the form with the switch unchanged", async () => {
    expect((await hr.patch("/api/admin/settings", { key: "ai_enabled", value: "true" })).status).toBe(403);
    expect((await hr.patch("/api/admin/settings", { key: "ai_enabled", value: "false" })).status).toBeLessThan(300);
    expect((await alex.patch("/api/admin/settings", { key: "ai_enabled", value: "true" })).status).toBe(403);
    expect((await admin.patch("/api/admin/settings", { key: "ai_enabled", value: "forse" })).status).toBe(400);
    expect((await enable()).status).toBeLessThan(300);
    expect((await alex.get("/api/ai/status")).body.enabled).toBe(true);
    expect((await hr.patch("/api/admin/settings", { updates: [{ key: "ai_enabled", value: "true" }, { key: "default_plan_period", value: "Annual 2026" }] })).status).toBe(200);
    expect((await enable(false)).status).toBe(200);
  });

  it("the status never shows the key; provider details only to administrators and HR", async () => {
    await enable();
    const forAdmin = (await admin.get("/api/ai/status")).body;
    expect(forAdmin).toHaveProperty("configured");
    expect(JSON.stringify(forAdmin)).not.toMatch(/test-key|sk-/);
    const forAlex = (await alex.get("/api/ai/status")).body;
    expect(Object.keys(forAlex).sort()).toEqual(["available", "enabled"]);
  });

  it.skipIf(LIVE)("on but without a provider: 503 not configured", async () => {
    await enable();
    const status = (await admin.get("/api/ai/status")).body;
    expect(status).toMatchObject({ enabled: true, available: false, configured: false, problem: "no_provider" });
    const res = await summary(alex, "path", alexId);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("ai_not_configured");
  });

  it("unauthenticated: 401; a wrong kind or subject: 400", async () => {
    await enable();
    const anon = new Client();
    expect((await anon.post("/api/ai/summaries", { kind: "plan", subjectId: 1 })).status).toBe(401);
    expect((await anon.get("/api/ai/status")).status).toBe(401);
    if (!LIVE) return; // without a provider the answer is 503 before the body is read
    expect((await alex.post("/api/ai/summaries", { kind: "boh", subjectId: 1 })).status).toBe(400);
    expect((await alex.post("/api/ai/summaries", { kind: "plan", subjectId: "1" })).status).toBe(400);
  });
});

describe.skipIf(!LIVE)("with a provider", () => {
  let planId: number;
  let meetingId: number;

  beforeAll(async () => {
    await enable();
    planId = (await hr.post("/api/plans", { employeeId: alexId, title: "Piano per la sintesi", targetRole: "Tech Lead", startDate: "2026-01-01", targetCompletionDate: "2027-12-31", goals: [{ title: "Guidare un progetto", frameworkCategory: "experiential_70" }] })).body.id;
    meetingId = (await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: "2026-03-10", topic: "Carichi", notes: "Nota condivisa visibile", nextSteps: "Rivedere", privateNote: "SEGRETO-DEL-MANAGER" })).body.id;
  });

  it("a plan: the text comes back, the second request is served from the saved one", async () => {
    received.length = 0;
    const first = await summary(alex, "plan", planId);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ text: "Sintesi di prova", cached: false, provider: "openai_compatible", model: "mock" });
    expect(received).toHaveLength(1);
    expect(received[0].auth).toBe("Bearer test-key");
    expect(received[0].body.model).toBe("mock");
    expect(JSON.stringify(received[0].body)).toContain("Guidare un progetto");
    const second = await summary(alex, "plan", planId);
    expect(second.body).toMatchObject({ text: "Sintesi di prova", cached: true });
    expect(received).toHaveLength(1);
  });

  it("a change in the plan gives a new summary", async () => {
    received.length = 0;
    expect((await hr.patch(`/api/plans/${planId}`, { careerVision: "Una visione nuova e diversa" })).status).toBe(200);
    expect((await summary(alex, "plan", planId)).body.cached).toBe(false);
    expect(received).toHaveLength(1);
  });

  it("the plan of somebody else is not summarised for you", async () => {
    received.length = 0;
    expect((await summary(priya, "plan", planId)).status).toBe(403);
    expect((await summary(marcus, "plan", planId)).status).toBe(403);
    expect((await summary(alex, "plan", 999999)).status).toBe(404);
    expect(received).toHaveLength(0);
    for (const who of [sarah, hr, admin]) expect((await summary(who, "plan", planId)).status).toBe(200);
  });

  it("a meeting: the shared notes go, the private note never", async () => {
    received.length = 0;
    for (const who of [alex, sarah, hr]) expect((await summary(who, "meeting", meetingId)).status).toBe(200);
    expect(received.length).toBeGreaterThan(0);
    const sent = JSON.stringify(received.map((r) => r.body));
    expect(sent).toContain("Nota condivisa visibile");
    expect(sent).not.toContain("SEGRETO-DEL-MANAGER");
    expect((await summary(marcus, "meeting", meetingId)).status).toBe(403);
    expect((await summary(priya, "meeting", meetingId)).status).toBe(403);
  });

  it("a path: the person, their manager, HR and administrators; nobody else; no contact details", async () => {
    received.length = 0;
    for (const who of [alex, sarah, hr, admin]) expect((await summary(who, "path", alexId)).status).toBe(200);
    expect((await summary(marcus, "path", alexId)).status).toBe(403);
    expect((await summary(david, "path", alexId)).status).toBe(403);
    expect((await summary(alex, "path", 999999)).status).toBe(404);
    const sent = JSON.stringify(received.map((r) => r.body));
    expect(sent).toContain("Piano per la sintesi");
    expect(sent).not.toContain("@company.internal");
    expect(sent).not.toContain("SEGRETO-DEL-MANAGER");
    expect(sent).not.toMatch(/flightRisk|performance|potential/i);
  });

  it("the path holds the recognitions of the person; the same data gives the same saved text to whoever may read it", async () => {
    await priya.post("/api/recognitions", { recipientId: alexId, message: "Riconoscimento-riservato-xyz", visibility: "restricted" });
    await priya.post("/api/recognitions", { recipientId: alexId, message: "Riconoscimento-pubblico-xyz", visibility: "public" });
    received.length = 0;
    expect((await summary(alex, "path", alexId)).body.cached).toBe(false);
    const sent = JSON.stringify(received[0].body);
    expect(sent).toContain("Riconoscimento-riservato-xyz");
    expect(sent).toContain("Riconoscimento-pubblico-xyz");
    // the manager reads exactly the same: the saved text is reused, nothing is sent again
    expect((await summary(sarah, "path", alexId)).body.cached).toBe(true);
    expect(received).toHaveLength(1);
  });

  it("a provider that fails: 502 with a code, no key in the answer, nothing saved", async () => {
    const id = (await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: "2026-03-11", topic: "FAILPLEASE", notes: "x" })).body.id;
    const res = await summary(sarah, "meeting", id);
    expect(res.status).toBe(502);
    expect(res.body.code).toBe("ai_provider_error");
    expect(JSON.stringify(res.body)).not.toContain("test-key");
    received.length = 0;
    expect((await summary(sarah, "meeting", id)).status).toBe(502);
    expect(received).toHaveLength(1); // asked again: nothing was saved
  });

  it("the audit log records who asked, never the text", async () => {
    const log = JSON.stringify((await admin.get("/api/admin/audit?action=ai.summary")).body);
    expect(log).toContain("ai.summary");
    expect(log).not.toContain("Sintesi di prova");
    expect(log).not.toContain("Nota condivisa visibile");
  });

  it("at most 30 new summaries an hour for one person; saved ones do not count", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 31; i++) ids.push((await david.post("/api/one-to-one", { heldOn: "2026-04-01", topic: `Incontro ${i}`, notes: `Note ${i}` })).body.id);
    const statuses: number[] = [];
    for (const id of ids) statuses.push((await summary(david, "meeting", id)).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
    expect((await summary(david, "meeting", ids[0])).status).toBe(200); // saved: free
  });
});
