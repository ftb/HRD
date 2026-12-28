import { strToU8, zipSync } from "fflate";
import { deflateSync } from "node:zlib";

/**
 * Personal alerts in Microsoft Teams, sent through Microsoft Graph with the application's own identity (client credentials,
 * no signed-in user). A Graph application cannot write a 1:1 chat message; what it can do is send an **activity feed
 * notification** (the bell of Teams) with `POST /users/{id}/teamwork/sendActivityNotification` and the application permission
 * `TeamsActivity.Send`. For that the person needs the Teams app of TalentForge installed (the administration downloads the
 * package from Administration > Integrations and distributes it from the Teams admin center).
 *
 * The registration in Microsoft Entra is configured by three environment variables: TEAMS_TENANT_ID, TEAMS_CLIENT_ID and
 * TEAMS_CLIENT_SECRET. Without them the integration is off and nothing changes for anybody.
 */

/** The Entra registration used to call Graph, plus the two base addresses (overridable only outside production, for the tests). */
export interface TeamsConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  loginBase: string;
  graphBase: string;
}

/** The id of the type of alert declared in the Teams app manifest. */
export const ACTIVITY_TYPE = "planAlert";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Teams settings from the environment, or null when the integration is off or incomplete: TEAMS_TENANT_ID and
 * TEAMS_CLIENT_ID must be GUIDs and TEAMS_CLIENT_SECRET must be set. TEAMS_LOGIN_URL and TEAMS_GRAPH_URL replace the
 * Microsoft addresses (a test double) and are ignored in production.
 */
export function teamsConfig(env: Record<string, string | undefined> = process.env): TeamsConfig | null {
  const tenantId = env.TEAMS_TENANT_ID?.trim() ?? "";
  const clientId = env.TEAMS_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.TEAMS_CLIENT_SECRET ?? "";
  if (!GUID.test(tenantId) || !GUID.test(clientId) || !clientSecret.trim()) return null;
  const override = env.NODE_ENV !== "production";
  const strip = (v: string) => v.replace(/\/+$/, "");
  return {
    tenantId,
    clientId,
    clientSecret,
    loginBase: override && env.TEAMS_LOGIN_URL ? strip(env.TEAMS_LOGIN_URL) : "https://login.microsoftonline.com",
    graphBase: override && env.TEAMS_GRAPH_URL ? strip(env.TEAMS_GRAPH_URL) : "https://graph.microsoft.com",
  };
}

/** How an attempt went: `error` is a short reason, never the raw answer of Microsoft. */
export type TeamsResult = { ok: true } | { ok: false; error: string };

/** What an alert says: `text` is the line in the activity feed, `preview` the smaller line under it (the plan title). */
export interface TeamsAlert {
  text: string;
  preview: string;
}

/** The address Teams opens when somebody clicks the alert: the app itself. */
export const appDeepLink = (clientId: string) => `https://teams.microsoft.com/l/app/${clientId}`;

/** The body of `sendActivityNotification` for an alert of ACTIVITY_TYPE (the text is the template parameter `message`). */
export function activityBody(clientId: string, alert: TeamsAlert) {
  return {
    topic: { source: "text", value: "TalentForge", webUrl: appDeepLink(clientId) },
    activityType: ACTIVITY_TYPE,
    previewText: { content: alert.preview.slice(0, 150) },
    templateParameters: [{ name: "message", value: alert.text.slice(0, 500) }],
  };
}

// ---------------------------------------------------------------------------------------------
// Token

type TokenState = { key: string; token: string; expiresAt: number };
const g = globalThis as typeof globalThis & { __hrdTeamsToken?: TokenState; __hrdTeamsTokenPending?: { key: string; promise: Promise<string> } };

/** Forgets the stored token (after Graph refused it, or in the tests). */
export function clearTeamsToken(): void {
  g.__hrdTeamsToken = undefined;
  g.__hrdTeamsTokenPending = undefined;
}

/**
 * An access token for Graph (client credentials), kept until a minute before it expires and shared by the requests that
 * arrive while it is being fetched. Throws an Error with a short reason when Microsoft refuses.
 */
export async function graphToken(cfg: TeamsConfig, now: number = Date.now()): Promise<string> {
  const key = `${cfg.loginBase}|${cfg.tenantId}|${cfg.clientId}`;
  const cached = g.__hrdTeamsToken;
  if (cached && cached.key === key && cached.expiresAt - 60_000 > now) return cached.token;
  if (g.__hrdTeamsTokenPending?.key === key) return g.__hrdTeamsTokenPending.promise;

  const promise = (async () => {
    const res = await fetch(`${cfg.loginBase}/${cfg.tenantId}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!res.ok) throw new Error(res.status === 400 || res.status === 401 ? "Microsoft refused the client credentials" : `token request failed (HTTP ${res.status})`);
    const data = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (!data || typeof data.access_token !== "string") throw new Error("Microsoft sent no access token");
    const seconds = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3000;
    g.__hrdTeamsToken = { key, token: data.access_token, expiresAt: Date.now() + seconds * 1000 };
    return data.access_token;
  })();
  g.__hrdTeamsTokenPending = { key, promise };
  try {
    return await promise;
  } finally {
    if (g.__hrdTeamsTokenPending?.promise === promise) g.__hrdTeamsTokenPending = undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Sending

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A short reason for an HTTP status Graph answered. */
export function graphErrorText(status: number): string {
  if (status === 401) return "Graph refused the token";
  if (status === 403) return "not allowed: the Teams app is not installed for this person, or the permission TeamsActivity.Send is not granted";
  if (status === 404) return "this person was not found in Microsoft 365";
  if (status === 429) return "Graph is limiting the requests";
  return `Graph answered HTTP ${status}`;
}

/**
 * Sends one alert to one person. `recipient` is the person's Entra object id (what SCIM stores as `externalId`) or, without
 * it, their user principal name (their email). One more try after a 401 (a token revoked early) and after a 429 or a 5xx
 * (waiting what Graph asks, at most 5 seconds); never throws.
 */
export async function sendTeamsAlert(cfg: TeamsConfig, recipient: string, alert: TeamsAlert): Promise<TeamsResult> {
  const url = `${cfg.graphBase}/v1.0/users/${encodeURIComponent(recipient)}/teamwork/sendActivityNotification`;
  const body = JSON.stringify(activityBody(cfg.clientId, alert));
  let last = "failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const token = await graphToken(cfg);
      const res = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      res.body?.cancel().catch(() => {});
      if (res.status === 204 || res.status === 200 || res.status === 202) return { ok: true };
      last = graphErrorText(res.status);
      if (res.status === 401) {
        clearTeamsToken();
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.headers.get("retry-after"));
        await sleep(Math.min(5000, Number.isFinite(wait) && wait > 0 ? wait * 1000 : 1000));
        continue;
      }
      return { ok: false, error: last };
    } catch (err) {
      last = err instanceof Error && /^(Microsoft|token request)/.test(err.message) ? err.message : "connection failed";
      if (attempt === 0 && last === "connection failed") continue;
      return { ok: false, error: last };
    }
  }
  return { ok: false, error: last };
}

// ---------------------------------------------------------------------------------------------
// The Teams app package

// CRC-32 of the PNG chunks.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(strToU8(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** A square RGBA PNG: `pixel(x, y)` gives the colour of each pixel. */
export function makePng(size: number, pixel: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const raw = new Uint8Array(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}

// A "T": a bar across the top and a stem, in a square of `size` (as fractions of it).
const inT = (x: number, y: number, size: number) => {
  const u = x / size;
  const v = y / size;
  return (v >= 0.28 && v < 0.42 && u >= 0.24 && u < 0.76) || (v >= 0.42 && v < 0.74 && u >= 0.44 && u < 0.56);
};

/** The two icons Teams asks for: 192x192 in colour and 32x32 white on transparent. */
export function teamsIcons(): { color: Uint8Array; outline: Uint8Array } {
  return {
    color: makePng(192, (x, y) => (inT(x, y, 192) ? [255, 255, 255, 255] : [79, 70, 229, 255])),
    outline: makePng(32, (x, y) => (inT(x, y, 32) ? [255, 255, 255, 255] : [0, 0, 0, 0])),
  };
}

/** The manifest of the Teams app (schema 1.17): a personal tab that opens the app, and the alert type used by the notifications. */
export function teamsManifest(cfg: TeamsConfig, baseUrl: string) {
  const origin = new URL(baseUrl).origin;
  return {
    $schema: "https://developer.microsoft.com/en-us/json-schemas/teams/v1.17/MicrosoftTeams.schema.json",
    manifestVersion: "1.17",
    version: "1.0.0",
    id: cfg.clientId,
    developer: { name: "TalentForge", websiteUrl: origin, privacyUrl: origin, termsOfUseUrl: origin },
    name: { short: "TalentForge", full: "TalentForge development plans" },
    description: {
      short: "Alerts about your development plans",
      full: "TalentForge tells you in Teams when a development plan needs your signature, is about to end, is overdue or has no check-in for too long.",
    },
    icons: { outline: "outline.png", color: "color.png" },
    accentColor: "#4F46E5",
    staticTabs: [{ entityId: "home", name: "TalentForge", contentUrl: `${origin}/teams-tab`, websiteUrl: origin, scopes: ["personal"] }],
    activities: { activityTypes: [{ type: ACTIVITY_TYPE, description: "Alerts about development plans", templateText: "{message}" }] },
    validDomains: [new URL(origin).host],
    webApplicationInfo: { id: cfg.clientId, resource: origin },
  };
}

/** The package to upload in the Teams admin center: a zip with manifest.json, color.png and outline.png. */
export function teamsAppPackage(cfg: TeamsConfig, baseUrl: string): Uint8Array {
  const icons = teamsIcons();
  return zipSync({ "manifest.json": strToU8(JSON.stringify(teamsManifest(cfg, baseUrl), null, 2)), "color.png": icons.color, "outline.png": icons.outline }, { level: 6 });
}
