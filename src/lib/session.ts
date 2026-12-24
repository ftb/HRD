import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

/**
 * Name of the signed session cookie.
 */
export const SESSION_COOKIE = "hrd_session";
/**
 * Lifetime of a session cookie, in seconds (8 hours).
 */
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

/**
 * What the signed session cookie carries. The fields marked as filled in from the database are never trusted from the cookie.
 */
export interface SessionData {
  uid: number;
  role: string;
  exp: number; // unix seconds
  /** Random id of this sign-in; its hash is a row of the sessions table, which is what makes revocation immediate. */
  sid: string;
  /** Row id in the sessions table. Filled in from the database by requireSession, never read from the cookie. */
  sessionId?: number;
  /** Filled in from the database by requireSession, never read from the cookie. */
  mustChangePassword?: boolean;
}

const globalForSecret = globalThis as typeof globalThis & { __hrdDevSessionSecret?: string };

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 32) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET (at least 32 characters) must be set in production");
  }

  // Development only: random secret per process, sessions reset on restart.
  globalForSecret.__hrdDevSessionSecret ??= randomBytes(32).toString("hex");
  return globalForSecret.__hrdDevSessionSecret;
}

/**
 * Secrets that are still accepted for checking (never for signing): SESSION_SECRET_PREVIOUS, comma-separated.
 * Rotation: put the new secret in SESSION_SECRET and the old one here; after the session lifetime (8 hours)
 * every cookie signed with the old one has expired, and it can be removed. Nobody is signed out meanwhile.
 */
function getPreviousSecrets(): string[] {
  return (process.env.SESSION_SECRET_PREVIOUS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 32);
}

function signWith(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function sign(payload: string): string {
  return signWith(getSecret(), payload);
}

function signatureMatches(payload: string, signature: string): boolean {
  const received = Buffer.from(signature);
  // Every candidate is compared (no early exit on the first match) so timing does not tell which secret signed.
  let ok = false;
  for (const secret of [getSecret(), ...getPreviousSecrets()]) {
    const expected = Buffer.from(signWith(secret, payload));
    if (expected.length === received.length && timingSafeEqual(expected, received)) ok = true;
  }
  return ok;
}

/**
 * Signs a short-lived value that is not a session (for example the single-sign-on state cookie) with the same
 * secrets. The purpose is mixed into what is signed, so such a value can never be passed off as a session cookie
 * or as a value of another kind.
 */
export function signForPurpose(purpose: string, value: string): string {
  return signWith(getSecret(), `${purpose}\0${value}`);
}

/**
 * Checks a signature made by signForPurpose. Also accepts the previous secrets (SESSION_SECRET_PREVIOUS), so rotation signs nobody out.
 */
export function verifyForPurpose(purpose: string, value: string, signature: string): boolean {
  return signatureMatches(`${purpose}\0${value}`, signature);
}

function encodeSession(data: SessionData): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string | undefined): SessionData | null {
  if (!token) return null;

  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  if (!signatureMatches(payload, signature)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionData;
    if (
      typeof data.uid !== "number" ||
      typeof data.role !== "string" ||
      typeof data.exp !== "number" ||
      typeof data.sid !== "string" ||
      data.sid.length < 16 ||
      data.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

/** Returns the verified session for this request, or null. Identity and role come only from the signed cookie. */
export function readSession(req: NextRequest): SessionData | null {
  return decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
}

/**
 * Sets the signed session cookie on a response: httpOnly, SameSite=Lax, Secure in production, valid for SESSION_TTL_SECONDS.
 */
export function setSessionCookie(res: NextResponse, uid: number, role: string, sid: string): void {
  const token = encodeSession({
    uid,
    role,
    sid,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });

  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/**
 * Expires the session cookie on a response (sign-out).
 */
export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
