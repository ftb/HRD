import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { getClientIp } from "@/lib/client-ip";
import { API_IP_POLICY, lockRemainingSecondsFor, type Policy, registerEventFor } from "@/lib/login-throttle";
import { recordAudit } from "@/lib/audit";

/**
 * API keys of the public API (/api/v1). An administrator creates a key with a name, the scopes it may use and an optional
 * expiry; the key is shown once and only its SHA-256 is stored. A request carries it as `Authorization: Bearer <key>`.
 * The keys have 256 random bits, so a plain hash is enough (there is nothing to guess and no password to stretch).
 * authenticateApiKey is the only way a v1 handler learns who is calling; it also applies the rate limit and the lock on
 * repeated wrong keys.
 */

/** What a key may read. Every scope is read-only: the public API does not write. */
export const API_SCOPES = ["employees:read", "plans:read", "catalog:read"] as const;
/** One of API_SCOPES. */
export type ApiScope = (typeof API_SCOPES)[number];

/** Type guard: the value is one of API_SCOPES. */
export const isApiScope = (v: unknown): v is ApiScope => typeof v === "string" && (API_SCOPES as readonly string[]).includes(v);

/** Every key starts with this, so a leaked one is recognisable (and found by secret scanners). */
export const API_KEY_PREFIX = "hrd_";
/** Characters of the key kept in clear to recognise it in the list ("hrd_" and the first 8 of the secret). */
export const API_KEY_VISIBLE_CHARS = 12;
/** Longest key name accepted, in characters. */
export const MAX_API_KEY_NAME = 120;
/** Longest life a key can be given, in days (five years). */
export const MAX_API_KEY_DAYS = 5 * 366;

/** Requests a key may make per minute (API_RATE_LIMIT_PER_MINUTE, default 600). */
export function apiRatePolicy(env: Record<string, string | undefined> = process.env): Policy {
  const n = Number(env.API_RATE_LIMIT_PER_MINUTE);
  return { max: Number.isInteger(n) && n >= 1 ? n : 600, lockMs: 60_000 };
}

/** A new random key: "hrd_" and 43 URL-safe characters (256 bits). */
export function generateApiKey(): string {
  return API_KEY_PREFIX + randomBytes(32).toString("base64url");
}

/** The SHA-256 of a key, as stored. */
export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** The part of a key shown in the list. */
export const apiKeyPrefix = (key: string) => key.slice(0, API_KEY_VISIBLE_CHARS);

/** The scopes of a stored comma separated list, without anything that is not a scope (a scope removed in a later version). */
export function parseScopes(stored: string): ApiScope[] {
  return stored.split(",").map((s) => s.trim()).filter(isApiScope);
}

/** `active`, `revoked` or `expired` (a revoked key counts as revoked even when it also expired). */
export type ApiKeyStatus = "active" | "revoked" | "expired";

/** The state of a key at `now` (epoch ms). */
export function apiKeyStatus(key: { revokedAt: number | null; expiresAt: number | null }, now = Date.now()): ApiKeyStatus {
  if (key.revokedAt !== null) return "revoked";
  if (key.expiresAt !== null && key.expiresAt <= now) return "expired";
  return "active";
}

/** What can be wrong with a new key (the `code` of a 400 answer). */
export type ApiKeyProblem = "name_required" | "name_too_long" | "scopes_required" | "scope_invalid" | "expiry_invalid";

/** The message of each ApiKeyProblem, as returned by the API. */
export const API_KEY_PROBLEM_MESSAGES: Record<ApiKeyProblem, string> = {
  name_required: "A name is required",
  name_too_long: `The name is too long (at most ${MAX_API_KEY_NAME} characters)`,
  scopes_required: "Choose at least one scope",
  scope_invalid: `Unknown scope: use ${API_SCOPES.join(", ")}`,
  expiry_invalid: `expiresOn must be a future day (YYYY-MM-DD), at most ${MAX_API_KEY_DAYS} days away`,
};

/** A checked new key, ready to store. */
export interface NewApiKeyValues {
  name: string;
  scopes: ApiScope[];
  /** End of the chosen day (UTC) in epoch ms, or null for a key that does not expire. */
  expiresAt: number | null;
}

/**
 * Checks the body of "create a key": `name`, `scopes` (a list) and optionally `expiresOn` (a future day, YYYY-MM-DD, the
 * key works until the end of that day UTC).
 */
export function checkNewApiKey(body: Record<string, unknown>, now = Date.now()): NewApiKeyValues | { problem: ApiKeyProblem } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { problem: "name_required" };
  if (name.length > MAX_API_KEY_NAME) return { problem: "name_too_long" };

  if (!Array.isArray(body.scopes) || body.scopes.length === 0) return { problem: "scopes_required" };
  if (!body.scopes.every(isApiScope)) return { problem: "scope_invalid" };
  const scopes = API_SCOPES.filter((s) => (body.scopes as string[]).includes(s));

  let expiresAt: number | null = null;
  if (body.expiresOn !== undefined && body.expiresOn !== null && body.expiresOn !== "") {
    if (typeof body.expiresOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.expiresOn)) return { problem: "expiry_invalid" };
    const end = Date.parse(`${body.expiresOn}T23:59:59.999Z`);
    if (Number.isNaN(end) || new Date(end).toISOString().slice(0, 10) !== body.expiresOn) return { problem: "expiry_invalid" };
    if (end <= now || end > now + MAX_API_KEY_DAYS * 86_400_000) return { problem: "expiry_invalid" };
    expiresAt = end;
  }
  return { name, scopes, expiresAt };
}

/** The key as the Administration list shows it (never the key or its hash). */
export function apiKeyView(row: typeof apiKeys.$inferSelect, now = Date.now()) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.keyPrefix,
    scopes: parseScopes(row.scopes),
    status: apiKeyStatus(row, now),
    createdAt: row.createdAt.getTime(),
    createdByName: row.createdByName,
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
  };
}

/** The key that made a request, as the v1 handlers see it. */
export interface ApiCaller {
  id: number;
  name: string;
  scopes: ApiScope[];
}

const refuse = (status: number, error: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  NextResponse.json({ error, ...extra }, { status, headers });

/**
 * Identifies the caller of a v1 request and checks that its key has `scope` (pass null for an endpoint every key may use).
 * 401 for a missing, unknown, revoked or expired key (the same answer for all, so nothing is revealed), 403 when the key
 * lacks the scope, 429 when the key is over its rate limit or the IP address has sent too many wrong keys.
 */
export async function authenticateApiKey(req: NextRequest, scope: ApiScope | null): Promise<{ caller: ApiCaller } | { response: NextResponse }> {
  const ip = getClientIp(req.headers);
  if (ip) {
    const wait = await lockRemainingSecondsFor("api-ip", ip);
    if (wait > 0) return { response: refuse(429, "Too many requests with a wrong key", {}, { "Retry-After": String(wait) }) };
  }

  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const [row] = bearer && bearer.startsWith(API_KEY_PREFIX) ? await db.select().from(apiKeys).where(eq(apiKeys.keyHash, hashApiKey(bearer))) : [];

  if (!row || apiKeyStatus(row) !== "active") {
    if (ip) {
      const r = await registerEventFor("api-ip", ip, API_IP_POLICY);
      if (r.lockedNow) await recordAudit(null, "api.ip_blocked", "ip", null, { ip, failures: r.attempts });
    }
    return { response: refuse(401, "Invalid, revoked or missing API key", {}, { "WWW-Authenticate": 'Bearer realm="hrd-api"' }) };
  }

  const scopes = parseScopes(row.scopes);
  if (scope && !scopes.includes(scope)) return { response: refuse(403, `This key does not have the ${scope} scope`, { code: "scope_missing", scope }) };

  const policy = apiRatePolicy();
  const wait = await lockRemainingSecondsFor("api-key", String(row.id));
  if (wait > 0) return { response: refuse(429, "Rate limit exceeded", { code: "rate_limited" }, { "Retry-After": String(wait) }) };
  await registerEventFor("api-key", String(row.id), policy);

  // for the list in Administration: written at most once a minute
  const now = Date.now();
  await db.update(apiKeys).set({ lastUsedAt: now }).where(and(eq(apiKeys.id, row.id), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, now - 60_000))));

  return { caller: { id: row.id, name: row.name, scopes } };
}
