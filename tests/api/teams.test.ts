import http from "node:http";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, Client, USERS, employeeIdByEmail, loginAs, reseed, stepAside } from "./helpers";

/**
 * Personal alerts in Microsoft Teams, sent through Microsoft Graph. The app under test runs with TEAMS_* set and its Graph
 * addresses pointing at this file's test double (127.0.0.1:4020); the tests run with TEST_TEAMS_LOCAL=1.
 */

const LOCAL = process.env.TEST_TEAMS_LOCAL === "1";
const DATABASE_URL = process.env.DATABASE_URL;
const PORT = Number(process.env.TEST_TEAMS_PORT ?? 4020);
const CLIENT = "22222222-2222-4222-8222-222222222222";
const TENANT = "11111111-1111-4111-8111-111111111111";

let admin: Client, hr: Client, alex: Client, sarah: Client;
let alexId: number;
let putBack: () => Promise<void>;
let server: http.Server;
let tokenRequests: { path: string; form: Record<string, string> }[] = [];
let alerts: { user: string; auth: string | undefined; body: any }[] = [];
// How the double answers a recipient (the path segment after /users/): a status, default 204.
const answers = new Map<string, number>();

const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

beforeAll(async () => {
  await reseed();
  [admin, hr, alex, sarah] = await Promise.all([USERS.admin, USERS.hr, USERS.alex, USERS.sarah].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  if (!LOCAL) return;
  putBack = await stepAside(admin, alexId);
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = req.url ?? "";
      if (url === `/login/${TENANT}/oauth2/v2.0/token`) {
        tokenRequests.push({ path: url, form: Object.fromEntries(new URLSearchParams(raw)) });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ access_token: "test-graph-token", expires_in: 3600, token_type: "Bearer" }));
        return;
      }
      const m = url.match(/^\/graph\/v1\.0\/users\/([^/]+)\/teamwork\/sendActivityNotification$/);
      if (m && req.method === "POST") {
        const user = decodeURIComponent(m[1]);
        alerts.push({ user, auth: req.headers.authorization, body: JSON.parse(raw) });
        res.statusCode = answers.get(user) ?? 204;
        res.end();
        return;
      }
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(PORT, "127.0.0.1", r));
});

afterAll(async () => {
  await putBack?.();
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
});

async function alertsFor(user: string, count = 1, ms = 8000) {
  const until = Date.now() + ms;
  for (;;) {
    const found = alerts.filter((a) => a.user === user);
    if (found.length >= count || Date.now() > until) return found;
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function createPlan(title: string) {
  const res = await hr.post("/api/plans", { employeeId: alexId, title, targetRole: "Tech Lead", startDate: iso(-30), targetCompletionDate: iso(200) });
  expect(res.status).toBe(201);
  return res.body.id as number;
}

describe("who sees what", () => {
  it("is for administrators only, except the yes/no every signed-in person gets", async () => {
    for (const who of [hr, alex]) {
      expect((await who.get("/api/admin/teams")).status).toBe(403);
      expect((await who.post("/api/admin/teams/test")).status).toBe(403);
      expect((await who.get("/api/admin/teams/app-package")).status).toBe(403);
    }
    for (const path of ["/api/admin/teams", "/api/teams/status"]) expect((await new Client().get(path)).status).toBe(401);
    expect((await alex.get("/api/teams/status")).status).toBe(200);
  });

  it("checks notifyTeams in the profile", async () => {
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyTeams: "no" })).status).toBe(400);
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyTeams: false })).status).toBe(200);
    expect((await alex.get(`/api/employees/${alexId}`)).body.notifyTeams).toBe(false);
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyTeams: true })).status).toBe(200);
  });
});

describe.skipIf(!LOCAL)("the integration", () => {
  it("is on, shows the registration and never the secret", async () => {
    const res = await admin.get("/api/admin/teams");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ configured: true, tenantId: TENANT, clientId: CLIENT, permission: "TeamsActivity.Send" });
    expect(JSON.stringify(res.body)).not.toContain("teams-test-secret");
    expect((await alex.get("/api/teams/status")).body).toEqual({ available: true });
  });

  it("gives the Teams app package: manifest with the registration id, two icons, no secret", async () => {
    const res = await fetch(`${BASE}/api/admin/teams/app-package`, { headers: { cookie: admin.cookieHeader() } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toContain("talentforge-teams-app.zip");
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(["color.png", "manifest.json", "outline.png"]);
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    expect(manifest).toMatchObject({ id: CLIENT, webApplicationInfo: { id: CLIENT }, activities: { activityTypes: [{ type: "planAlert" }] } });
    expect(strFromU8(files["manifest.json"])).not.toContain("teams-test-secret");
    expect(Array.from(files["color.png"].subarray(1, 4))).toEqual([80, 78, 71]);
  });

  it("sends a test alert to the administrator, with the client credentials and the right body", async () => {
    alerts = [];
    tokenRequests = [];
    const res = await admin.post("/api/admin/teams/test");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, error: null });
    const [hit] = await alertsFor(USERS.admin);
    expect(hit.auth).toBe("Bearer test-graph-token");
    expect(hit.body).toMatchObject({ activityType: "planAlert", topic: { source: "text" } });
    expect(hit.body.topic.webUrl).toMatch(/^https:\/\/teams\.microsoft\.com\/l\/app\//);
    expect(hit.body.templateParameters[0].name).toBe("message");
    expect(hit.body.templateParameters[0].value).toMatch(/TalentForge/);
    // a token may have been fetched before (the app keeps it); if it was, it was asked the Microsoft way
    for (const t of tokenRequests) expect(t.form).toEqual({ client_id: CLIENT, client_secret: "teams-test-secret", scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" });
  });

  it("alerts the person and the manager when a plan is created, in each one's language, and counts them", async () => {
    alerts = [];
    const before = (await admin.get("/api/admin/teams")).body.sent as number;
    await createPlan("Piano per Teams");
    const [toAlex] = await alertsFor(USERS.alex);
    const [toSarah] = await alertsFor(USERS.sarah);
    for (const a of [toAlex, toSarah]) {
      expect(a.body.templateParameters[0].value).toContain("Piano per Teams");
      expect(a.body.previewText.content).toBe("Piano per Teams");
    }
    let sent = before;
    for (let i = 0; i < 30 && sent < before + 2; i++) {
      await new Promise((r) => setTimeout(r, 200));
      sent = (await admin.get("/api/admin/teams")).body.sent;
    }
    expect(sent).toBe(before + 2);
  });

  it("sends nothing to a person who switched Teams alerts off, and still alerts the manager", async () => {
    alerts = [];
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyTeams: false })).status).toBe(200);
    try {
      await createPlan("Piano senza Teams");
      expect(await alertsFor(USERS.sarah)).toHaveLength(1);
      await new Promise((r) => setTimeout(r, 500));
      expect(alerts.filter((a) => a.user === USERS.alex)).toHaveLength(0);
    } finally {
      await alex.patch(`/api/employees/${alexId}`, { notifyTeams: true });
    }
  });

  it("uses the Entra object id of the person when it is known", async () => {
    const { default: mysql } = await import("mysql2/promise");
    const conn = await mysql.createConnection(DATABASE_URL!);
    try {
      alerts = [];
      await conn.query("UPDATE employees SET scim_external_id = 'oid-alex-0001' WHERE id = ?", [alexId]);
      await createPlan("Piano con object id");
      expect(await alertsFor("oid-alex-0001")).toHaveLength(1);
      expect(alerts.filter((a) => a.user === USERS.alex)).toHaveLength(0);
    } finally {
      await conn.query("UPDATE employees SET scim_external_id = NULL WHERE id = ?", [alexId]);
      await conn.end();
    }
  });

  it("counts a refusal as failed, and the request that caused it still works", async () => {
    alerts = [];
    answers.set(USERS.sarah, 403); // the Teams app is not installed for the manager
    try {
      const before = (await admin.get("/api/admin/teams")).body.failed as number;
      await createPlan("Piano con rifiuto");
      expect(await alertsFor(USERS.alex)).toHaveLength(1);
      let failed = before;
      for (let i = 0; i < 30 && failed < before + 1; i++) {
        await new Promise((r) => setTimeout(r, 200));
        failed = (await admin.get("/api/admin/teams")).body.failed;
      }
      expect(failed).toBe(before + 1);
      // the in-app notification is there all the same
      const items = (await sarah.get("/api/notifications")).body.items;
      expect(items.some((n: any) => n.kind === "sign_requested")).toBe(true);
    } finally {
      answers.delete(USERS.sarah);
    }
  });

  it("tells the administrator why a test failed, briefly", async () => {
    answers.set(USERS.admin, 404);
    try {
      const res = await admin.post("/api/admin/teams/test");
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(false);
      expect(res.body.error).toMatch(/not found/);
    } finally {
      answers.delete(USERS.admin);
    }
  });

  it("asks Microsoft for a token once, not once per alert", async () => {
    tokenRequests = [];
    alerts = [];
    for (let i = 0; i < 3; i++) await admin.post("/api/admin/teams/test");
    expect(alerts).toHaveLength(3);
    expect(tokenRequests.length).toBeLessThanOrEqual(1);
  });
});

describe("the Teams tab", () => {
  it("may be framed by Microsoft 365 and by nobody else; every other page still refuses frames", async () => {
    const tab = await fetch(`${BASE}/teams-tab`);
    expect(tab.status).toBe(200);
    expect(tab.headers.get("x-frame-options")).toBeNull();
    const csp = tab.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/frame-ancestors https:\/\/teams\.microsoft\.com /);
    expect(csp).not.toContain("frame-ancestors 'none'");
    expect(await tab.text()).toContain("teams-tab-open");

    for (const path of ["/", "/login", "/api/health"]) {
      const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
      expect(res.headers.get("x-frame-options"), path).toBe("DENY");
      if (!path.startsWith("/api")) expect(res.headers.get("content-security-policy"), path).toContain("frame-ancestors 'none'");
    }
  });
});
