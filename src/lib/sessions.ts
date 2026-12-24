import { createHash, randomBytes } from "node:crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { getClientIp } from "@/lib/client-ip";
import { SESSION_TTL_SECONDS } from "@/lib/session";

/**
 * Sessions are kept on the server, one row per sign-in. The cookie is signed and carries a random
 * session id; a request is accepted only while the row for that id exists and has not expired, so
 * deleting the row ends the session on the very next request. Only the SHA-256 of the id is stored.
 */

/** How often last-seen is written, so reading a page does not mean a write on every request. */
const TOUCH_EVERY_MS = 60 * 1000;

/**
 * SHA-256 of a session id, the only form in which it is stored.
 */
export const hashSid = (sid: string) => createHash("sha256").update(sid).digest("hex");

/**
 * A live session as listed to its owner (never contains the session id or its hash).
 */
export interface SessionInfo {
  id: number;
  current: boolean;
  createdAt: string;
  lastSeenAt: number;
  expiresAt: number;
  userAgent: string | null;
  ip: string | null;
}

/** Starts a session for the employee and returns the id to put in the cookie. */
export async function createSession(employeeId: number, headers: Headers): Promise<string> {
  const sid = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.insert(sessions).values({
    tokenHash: hashSid(sid),
    employeeId,
    lastSeenAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
    userAgent: headers.get("user-agent")?.slice(0, 255) ?? null,
    ip: getClientIp(headers),
  });
  // Housekeeping: this person's expired sessions are of no use to anyone.
  await db.delete(sessions).where(and(eq(sessions.employeeId, employeeId), lt(sessions.expiresAt, now))).catch(() => undefined);
  return sid;
}

/** The row id of the session if it is still valid for this employee, otherwise null. */
export async function findActiveSession(sid: string, employeeId: number, now = Date.now()): Promise<number | null> {
  const [row] = await db.select().from(sessions).where(eq(sessions.tokenHash, hashSid(sid)));
  if (!row || row.employeeId !== employeeId || row.expiresAt <= now) return null;
  if (now - row.lastSeenAt > TOUCH_EVERY_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.id)).catch(() => undefined);
  }
  return row.id;
}

/**
 * The employee's sessions that have not expired, most recently used first; `current` marks the one making the request.
 */
export async function listSessions(employeeId: number, currentSessionId?: number, now = Date.now()): Promise<SessionInfo[]> {
  const rows = await db.select().from(sessions).where(eq(sessions.employeeId, employeeId));
  return rows
    .filter((r) => r.expiresAt > now)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .map((r) => ({
      id: r.id,
      current: r.id === currentSessionId,
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt,
      expiresAt: r.expiresAt,
      userAgent: r.userAgent,
      ip: r.ip,
    }));
}

/** Ends one session of the employee. Returns false when there is no such session for that employee. */
export async function revokeSession(employeeId: number, sessionId: number): Promise<boolean> {
  const [row] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.employeeId, employeeId)));
  if (!row) return false;
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  return true;
}

/** Ends every session of the employee, or every one except `exceptSessionId`. Returns how many were ended. */
export async function revokeAllSessions(employeeId: number, exceptSessionId?: number): Promise<number> {
  const where =
    exceptSessionId === undefined
      ? eq(sessions.employeeId, employeeId)
      : and(eq(sessions.employeeId, employeeId), ne(sessions.id, exceptSessionId));
  const [result] = await db.delete(sessions).where(where);
  return (result as { affectedRows?: number }).affectedRows ?? 0;
}

/** Ends the session with this cookie id (logout). */
export async function endSessionBySid(sid: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashSid(sid)));
}
