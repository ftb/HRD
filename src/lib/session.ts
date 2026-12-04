import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE = "hrd_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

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

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function encodeSession(data: SessionData): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string | undefined): SessionData | null {
  if (!token) return null;

  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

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

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
