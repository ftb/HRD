import { createHash } from "node:crypto";
import http from "node:http";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { BASE, Client } from "./helpers";

/**
 * A stand-in for Microsoft Entra ID: discovery, keys, the token endpoint with PKCE and client secret checks.
 * The app under test is started against it (OIDC_ISSUER=http://127.0.0.1:<port>), see tests/README.md.
 */
export const IDP_PORT = Number(process.env.TEST_IDP_PORT ?? 4010);
export const ISSUER = `http://127.0.0.1:${IDP_PORT}`;
export const CLIENT_ID = process.env.TEST_OIDC_CLIENT_ID ?? "test-client";
export const CLIENT_SECRET = process.env.TEST_OIDC_CLIENT_SECRET ?? "test-secret";
export const SCIM_TOKEN = process.env.TEST_SCIM_TOKEN ?? "scim-test-token-scim-test-token-0123456789";
export const TENANT = "00000000-1111-2222-3333-444444444444";

export const SSO_ENABLED = process.env.TEST_SSO === "1";
export const SSO_ONLY = process.env.TEST_AUTH_MODE === "sso";

export interface Claims {
  oid: string;
  email?: string;
  preferred_username?: string;
  name?: string;
  email_verified?: boolean;
  tid?: string;
}

/** What the next token should get wrong, to see that the app refuses it. */
export interface Tamper {
  nonce?: string;
  audience?: string;
  issuer?: string;
  expired?: boolean;
  otherKey?: boolean;
  alg?: "HS256";
}

interface Pending {
  claims: Claims;
  nonce: string;
  challenge: string;
  tamper: Tamper;
}

let server: http.Server | null = null;
let signKey: CryptoKey;
let otherKey: CryptoKey;
let jwk: JWK;
const pending = new Map<string, Pending>();
let counter = 0;

/** Started once for the whole run by global-setup (the tests run in other processes and talk to it over HTTP). */

export async function startIdp(): Promise<void> {
  const pair = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  signKey = pair.privateKey;
  otherKey = other.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };

  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", ISSUER);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/.well-known/openid-configuration") {
      return json(200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
        end_session_endpoint: `${ISSUER}/logout`,
      });
    }
    // For browser tests: "signs in" whoever login_hint names, with no page, and sends the browser back.
    if (url.pathname === "/authorize") {
      const hint = url.searchParams.get("login_hint") ?? "";
      const code = `browser-${++counter}-${Math.random().toString(36).slice(2)}`;
      pending.set(code, {
        claims: { oid: `oid-${hint}`, email: hint, name: hint },
        nonce: url.searchParams.get("nonce")!,
        challenge: url.searchParams.get("code_challenge")!,
        tamper: {},
      });
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state")!);
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }
    if (url.pathname === "/jwks") return json(200, { keys: [jwk] });
    // Test-only: the tests (other processes) say what the next code stands for.
    if (url.pathname === "/_register" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const { code, ...entry } = JSON.parse(raw) as Pending & { code: string };
      pending.set(code, entry);
      return json(200, { ok: true });
    }
    if (url.pathname === "/token" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      const entry = pending.get(form.get("code") ?? "");
      pending.delete(form.get("code") ?? ""); // a code works once
      if (!entry) return json(400, { error: "invalid_grant" });
      if (form.get("client_id") !== CLIENT_ID || form.get("client_secret") !== CLIENT_SECRET) return json(401, { error: "invalid_client" });
      const verifier = form.get("code_verifier") ?? "";
      if (createHash("sha256").update(verifier).digest("base64url") !== entry.challenge) return json(400, { error: "invalid_grant", error_description: "PKCE" });

      const t = entry.tamper;
      const now = Math.floor(Date.now() / 1000);
      const jwt = new SignJWT({ ...entry.claims, tid: entry.claims.tid ?? TENANT, nonce: t.nonce ?? entry.nonce })
        .setProtectedHeader({ alg: t.alg ?? "RS256", kid: "k1" })
        .setIssuer(t.issuer ?? ISSUER)
        .setAudience(t.audience ?? CLIENT_ID)
        .setSubject(`pairwise-${entry.claims.oid}`) // Entra's sub differs from oid: the app must use oid
        .setIssuedAt(now - (t.expired ? 7200 : 0))
        .setExpirationTime(now + (t.expired ? -3600 : 3600));
      const idToken = t.alg === "HS256" ? await jwt.sign(new TextEncoder().encode("x".repeat(32))) : await jwt.sign(t.otherKey ? otherKey : signKey);
      return json(200, { id_token: idToken, token_type: "Bearer" });
    }
    json(404, { error: "not_found" });
  });
  await new Promise<void>((resolve) => server!.listen(IDP_PORT, "127.0.0.1", resolve));
}

export async function stopIdp(): Promise<void> {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
}

export interface SsoOutcome {
  /** Where the callback sent the browser. */
  location: string;
  /** The sso_error of that address, if any. */
  error: string | null;
  signedIn: boolean;
  client: Client;
  authorize: URL;
}

/** Drives a browser through the whole flow: start, the provider's answer (with the claims given), callback. */
export async function ssoSignIn(
  claims: Claims,
  options: { tamper?: Tamper; client?: Client; state?: (real: string) => string; skipCookie?: boolean } = {}
): Promise<SsoOutcome> {
  const client = options.client ?? new Client();
  const start = await client.get("/api/auth/sso/login");
  if (start.status !== 303) throw new Error(`SSO start answered ${start.status}`);
  const authorize = new URL(start.headers.get("location")!);
  const code = `code-${++counter}-${Math.random().toString(36).slice(2)}`;
  await fetch(`${ISSUER}/_register`, {
    method: "POST",
    body: JSON.stringify({
      code,
      claims,
      nonce: authorize.searchParams.get("nonce")!,
      challenge: authorize.searchParams.get("code_challenge")!,
      tamper: options.tamper ?? {},
    }),
  });
  const state = options.state ? options.state(authorize.searchParams.get("state")!) : authorize.searchParams.get("state")!;
  const caller = options.skipCookie ? new Client() : client;
  const back = await caller.get(`/api/auth/sso/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`);
  const location = back.headers.get("location") ?? "";
  const error = new URL(location, BASE).searchParams.get("sso_error");
  const signedIn = !!caller.cookie("hrd_session");
  return { location, error, signedIn, client: caller, authorize };
}

export const scimHeaders = { authorization: `Bearer ${SCIM_TOKEN}` };

/** A client that speaks SCIM: bearer token on every call. */
export function scimClient(): Client {
  const c = new Client();
  c.setHeader("authorization", `Bearer ${SCIM_TOKEN}`);
  return c;
}
