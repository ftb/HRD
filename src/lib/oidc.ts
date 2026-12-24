import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { SsoConfig } from "@/lib/auth-mode";

/**
 * OpenID Connect, authorization code flow with PKCE, as a confidential client.
 * The id token is checked for signature (the provider's published keys, RS256 only), issuer, audience,
 * expiry, the nonce we sent and, for Entra ID, the tenant (`tid`).
 */

/**
 * The fields of the provider's discovery document that the sign-in uses.
 */
export interface DiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

const TIMEOUT_MS = 10_000;
const DISCOVERY_TTL_MS = 60 * 60 * 1000;
const discoveryCache = new Map<string, { doc: DiscoveryDoc; at: number }>();
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** The provider's endpoints, from its discovery document (cached for an hour). */
export async function discover(cfg: SsoConfig, now = Date.now()): Promise<DiscoveryDoc> {
  const cached = discoveryCache.get(cfg.issuer);
  if (cached && now - cached.at < DISCOVERY_TTL_MS) return cached.doc;

  const res = await fetch(`${cfg.issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`OIDC discovery failed: HTTP ${res.status}`);
  const doc = (await res.json()) as DiscoveryDoc;
  for (const key of ["issuer", "authorization_endpoint", "token_endpoint", "jwks_uri"] as const) {
    if (typeof doc[key] !== "string" || !doc[key]) throw new Error(`OIDC discovery document has no ${key}`);
  }
  // A document that names another issuer would let whoever controls that address mint tokens we accept.
  if (doc.issuer.replace(/\/+$/, "") !== cfg.issuer) throw new Error("OIDC discovery document names a different issuer");
  discoveryCache.set(cfg.issuer, { doc, at: now });
  return doc;
}

/**
 * A random URL-safe token (state, nonce or PKCE verifier), 32 random bytes by default.
 */
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
/**
 * The PKCE code challenge (S256) of a verifier.
 */
export const challengeFor = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/**
 * The address the browser is sent to for signing in at the provider: authorization code flow with PKCE, the state and the nonce.
 */
export function authorizeUrl(cfg: SsoConfig, doc: DiscoveryDoc, p: { state: string; nonce: string; verifier: string; loginHint?: string }): string {
  const url = new URL(doc.authorization_endpoint);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("scope", cfg.scopes);
  url.searchParams.set("state", p.state);
  url.searchParams.set("nonce", p.nonce);
  url.searchParams.set("code_challenge", challengeFor(p.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  if (p.loginHint) url.searchParams.set("login_hint", p.loginHint);
  return url.toString();
}

/** Trades the code for tokens and returns the id token. */
export async function exchangeCode(cfg: SsoConfig, doc: DiscoveryDoc, code: string, verifier: string): Promise<string> {
  const res = await fetch(doc.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !body.id_token) throw new Error(`Token request failed: ${body.error ?? res.status} ${body.error_description ?? ""}`.trim());
  return body.id_token;
}

/**
 * The claims of an id token that the app reads (Entra ID flavour: `oid`, `tid`, `upn`, ...).
 */
export interface IdClaims extends JWTPayload {
  oid?: string;
  tid?: string;
  email?: string;
  preferred_username?: string;
  upn?: string;
  name?: string;
  nonce?: string;
}

/** Verifies the id token; throws when anything is off. */
export async function verifyIdToken(cfg: SsoConfig, doc: DiscoveryDoc, idToken: string, nonce: string): Promise<IdClaims> {
  let jwks = jwksCache.get(doc.jwks_uri);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(doc.jwks_uri), { timeoutDuration: TIMEOUT_MS });
    jwksCache.set(doc.jwks_uri, jwks);
  }
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: doc.issuer,
    audience: cfg.clientId,
    algorithms: ["RS256"],
    clockTolerance: 60,
  });
  const claims = payload as IdClaims;
  if (claims.nonce !== nonce) throw new Error("Nonce mismatch");
  if (cfg.tenantId && claims.tid !== cfg.tenantId) throw new Error("Token is from another tenant");
  if (!(claims.oid ?? claims.sub)) throw new Error("Token has no subject");
  return claims;
}

/** The person's stable id at the provider: Entra's object id when present, otherwise the subject. */
export const subjectOf = (c: IdClaims) => String(c.oid ?? c.sub);

/** The email-like claims in order of trust; Entra's `email` is optional and `preferred_username` is the sign-in name. */
export function emailOf(c: IdClaims): string | null {
  for (const v of [c.email, c.preferred_username, c.upn]) {
    if (typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return v.trim().toLowerCase();
  }
  return null;
}

/**
 * The provider's sign-out address, or null when the provider has none or sign-out at the provider is switched off (`logoutAtIdp`).
 */
export function logoutUrl(cfg: SsoConfig, doc: DiscoveryDoc, postLogoutRedirect: string): string | null {
  if (!cfg.logoutAtIdp || !doc.end_session_endpoint) return null;
  const url = new URL(doc.end_session_endpoint);
  url.searchParams.set("post_logout_redirect_uri", postLogoutRedirect);
  return url.toString();
}
