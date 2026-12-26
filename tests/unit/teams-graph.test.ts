import { unzipSync, strFromU8 } from "fflate";
import { inflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_TYPE, activityBody, appDeepLink, clearTeamsToken, graphErrorText, makePng, sendTeamsAlert, teamsAppPackage, teamsConfig, teamsIcons, teamsManifest, type TeamsConfig } from "@/lib/teams-graph";

const TENANT = "11111111-1111-4111-8111-111111111111";
const CLIENT = "22222222-2222-4222-8222-222222222222";
const env = { TEAMS_TENANT_ID: TENANT, TEAMS_CLIENT_ID: CLIENT, TEAMS_CLIENT_SECRET: "s3cret", NODE_ENV: "test" };
const cfg: TeamsConfig = teamsConfig(env)!;

describe("teamsConfig", () => {
  it("is null unless the tenant and client ids are GUIDs and a secret is set", () => {
    expect(teamsConfig(env)).toMatchObject({ tenantId: TENANT, clientId: CLIENT, clientSecret: "s3cret", loginBase: "https://login.microsoftonline.com", graphBase: "https://graph.microsoft.com" });
    expect(teamsConfig({})).toBeNull();
    expect(teamsConfig({ ...env, TEAMS_TENANT_ID: "contoso.onmicrosoft.com" })).toBeNull();
    expect(teamsConfig({ ...env, TEAMS_CLIENT_ID: "nope" })).toBeNull();
    expect(teamsConfig({ ...env, TEAMS_CLIENT_SECRET: "  " })).toBeNull();
    expect(teamsConfig({ ...env, TEAMS_CLIENT_SECRET: undefined })).toBeNull();
  });
  it("takes the test doubles' addresses outside production only", () => {
    const over = { ...env, TEAMS_LOGIN_URL: "http://127.0.0.1:4020/login/", TEAMS_GRAPH_URL: "http://127.0.0.1:4020/graph" };
    expect(teamsConfig(over)).toMatchObject({ loginBase: "http://127.0.0.1:4020/login", graphBase: "http://127.0.0.1:4020/graph" });
    expect(teamsConfig({ ...over, NODE_ENV: "production" })).toMatchObject({ loginBase: "https://login.microsoftonline.com", graphBase: "https://graph.microsoft.com" });
  });
});

describe("the request body", () => {
  it("is a templated alert with the text as parameter and a Teams deep link", () => {
    const b = activityBody(CLIENT, { text: "Il piano «X» aspetta la tua firma.", preview: "X" });
    expect(b).toEqual({
      topic: { source: "text", value: "TalentForge", webUrl: `https://teams.microsoft.com/l/app/${CLIENT}` },
      activityType: ACTIVITY_TYPE,
      previewText: { content: "X" },
      templateParameters: [{ name: "message", value: "Il piano «X» aspetta la tua firma." }],
    });
    expect(b.topic.webUrl).toBe(appDeepLink(CLIENT));
  });
  it("cuts a long text and a long title", () => {
    const b = activityBody(CLIENT, { text: "t".repeat(900), preview: "p".repeat(400) });
    expect(b.templateParameters[0].value).toHaveLength(500);
    expect(b.previewText.content).toHaveLength(150);
  });
});

describe("graphErrorText", () => {
  it("gives a short reason and never raw text", () => {
    expect(graphErrorText(403)).toMatch(/not installed/);
    expect(graphErrorText(404)).toMatch(/not found/);
    expect(graphErrorText(429)).toMatch(/limiting/);
    expect(graphErrorText(502)).toBe("Graph answered HTTP 502");
  });
});

describe("sendTeamsAlert", () => {
  const fetchMock = vi.fn();
  const token = () => new Response(JSON.stringify({ access_token: "tok-1", expires_in: 3600 }), { status: 200 });
  const alert = { text: "Ciao", preview: "Piano" };

  beforeEach(() => {
    clearTeamsToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a token with the client credentials, then sends, and reuses the token", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("/oauth2/v2.0/token") ? token() : new Response(null, { status: 204 })));
    expect(await sendTeamsAlert(cfg, "oid-1", alert)).toEqual({ ok: true });
    expect(await sendTeamsAlert(cfg, "a@b.it", alert)).toEqual({ ok: true });
    const calls = fetchMock.mock.calls;
    const tokenCalls = calls.filter((c) => String(c[0]).includes("/oauth2/v2.0/token"));
    expect(tokenCalls).toHaveLength(1);
    expect(String(tokenCalls[0][0])).toBe(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`);
    const form = new URLSearchParams(String(tokenCalls[0][1].body));
    expect(Object.fromEntries(form)).toEqual({ client_id: CLIENT, client_secret: "s3cret", scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" });
    const sends = calls.filter((c) => String(c[0]).includes("sendActivityNotification"));
    expect(sends.map((c) => String(c[0]))).toEqual([
      "https://graph.microsoft.com/v1.0/users/oid-1/teamwork/sendActivityNotification",
      "https://graph.microsoft.com/v1.0/users/a%40b.it/teamwork/sendActivityNotification",
    ]);
    expect(sends[0][1].headers.authorization).toBe("Bearer tok-1");
    expect(JSON.parse(sends[0][1].body)).toEqual(activityBody(CLIENT, alert));
  });

  it("does not retry a refusal (403, 404) and explains it briefly", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("/oauth2/v2.0/token") ? token() : new Response("secret details", { status: 403 })));
    const r = await sendTeamsAlert(cfg, "oid-1", alert);
    expect(r).toEqual({ ok: false, error: graphErrorText(403) });
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("sendActivity"))).toHaveLength(1);
  });

  it("gets a new token and tries once more after a 401", async () => {
    let sends = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/oauth2/v2.0/token")) return token();
      sends += 1;
      return new Response(null, { status: sends === 1 ? 401 : 204 });
    });
    expect(await sendTeamsAlert(cfg, "oid-1", alert)).toEqual({ ok: true });
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/oauth2/v2.0/token"))).toHaveLength(2);
  });

  it("waits what Graph asks after a 429 and tries once more", async () => {
    let sends = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/oauth2/v2.0/token")) return token();
      sends += 1;
      return sends === 1 ? new Response(null, { status: 429, headers: { "retry-after": "1" } }) : new Response(null, { status: 204 });
    });
    const t0 = Date.now();
    expect(await sendTeamsAlert(cfg, "oid-1", alert)).toEqual({ ok: true });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
    expect(sends).toBe(2);
  });

  it("gives up after the second try", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("/oauth2/v2.0/token") ? token() : new Response(null, { status: 503, headers: { "retry-after": "0" } })));
    expect(await sendTeamsAlert(cfg, "oid-1", alert)).toEqual({ ok: false, error: "Graph answered HTTP 503" });
  });

  it("says so when Microsoft refuses the credentials, and when the network is down, without raw text", async () => {
    fetchMock.mockImplementation(async () => new Response('{"error":"invalid_client","error_description":"AADSTS7000215 secret"}', { status: 401 }));
    expect(await sendTeamsAlert(cfg, "oid-1", alert)).toEqual({ ok: false, error: "Microsoft refused the client credentials" });
    clearTeamsToken();
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new Error("getaddrinfo ENOTFOUND internal.example"));
    const r = await sendTeamsAlert(cfg, "oid-1", alert);
    expect(r).toEqual({ ok: false, error: "connection failed" });
  });
});

describe("the Teams app package", () => {
  it("draws PNGs of the size asked", () => {
    const { color, outline } = teamsIcons();
    for (const [png, size] of [[color, 192], [outline, 32]] as const) {
      expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const view = new DataView(png.buffer, png.byteOffset);
      expect([view.getUint32(16), view.getUint32(20)]).toEqual([size, size]);
    }
  });
  it("makes a PNG whose pixels can be read back", () => {
    const png = makePng(4, (x, y) => [x * 10, y * 10, 5, 255]);
    const len = new DataView(png.buffer, png.byteOffset).getUint32(33); // IDAT length
    const raw = inflateSync(png.subarray(41, 41 + len));
    expect(raw).toHaveLength(4 * (4 * 4 + 1));
    expect(Array.from(raw.subarray(1 + 4 * 2, 1 + 4 * 3))).toEqual([20, 0, 5, 255]); // row 0, x = 2
  });
  it("has the registration id, the alert type, the tab and the right domain", () => {
    const m = teamsManifest(cfg, "https://hr.example.com/some/path");
    expect(m).toMatchObject({
      manifestVersion: "1.17",
      id: CLIENT,
      webApplicationInfo: { id: CLIENT, resource: "https://hr.example.com" },
      validDomains: ["hr.example.com"],
      activities: { activityTypes: [{ type: ACTIVITY_TYPE, templateText: "{message}" }] },
      staticTabs: [{ contentUrl: "https://hr.example.com/teams-tab", scopes: ["personal"] }],
    });
    expect(JSON.stringify(m)).not.toContain("s3cret");
  });
  it("zips the manifest and the two icons, with no secret", () => {
    const files = unzipSync(teamsAppPackage(cfg, "https://hr.example.com"));
    expect(Object.keys(files).sort()).toEqual(["color.png", "manifest.json", "outline.png"]);
    expect(JSON.parse(strFromU8(files["manifest.json"])).id).toBe(CLIENT);
    expect(strFromU8(files["manifest.json"])).not.toContain("s3cret");
  });
});
