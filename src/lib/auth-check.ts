import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { clearSessionCookie, readSession, SessionData } from "@/lib/session";

const PRIVILEGED_ROLES = ["administrator", "hr_director"];

export function isPrivilegedRole(role: string | undefined | null): boolean {
  return !!role && PRIVILEGED_ROLES.includes(role);
}

/**
 * Returns the caller's session, or a 401 response to return from the handler.
 *
 * The signed cookie only proves who the caller is. The role is read from the database on every
 * request, so a demoted or deleted user loses access immediately instead of when the cookie expires.
 * A role sent by the client (body or header) is never read.
 */
export async function requireSession(
  req: NextRequest
): Promise<{ session: SessionData } | { response: NextResponse }> {
  const cookie = readSession(req);
  if (!cookie) {
    return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }

  const [user] = await db
    .select({ role: employees.role })
    .from(employees)
    .where(eq(employees.id, cookie.uid));

  if (!user) {
    const response = NextResponse.json({ error: "Authentication required" }, { status: 401 });
    clearSessionCookie(response);
    return { response };
  }

  return { session: { ...cookie, role: user.role } };
}

/** Deny by default: true only for a signed-in user who is currently an administrator or hr_director. */
export async function isAuthorizedAdminOrHr(req: NextRequest): Promise<boolean> {
  const auth = await requireSession(req);
  return "session" in auth && isPrivilegedRole(auth.session.role);
}

/**
 * Like requireSession, but also demands an administrator or hr_director (403 otherwise).
 * For endpoints behind the sections only HR and administrators can open: analytics, competency
 * matrix, course catalog, staff directory and administration.
 */
export async function requirePrivileged(
  req: NextRequest
): Promise<{ session: SessionData } | { response: NextResponse }> {
  const auth = await requireSession(req);
  if ("response" in auth) return auth;
  if (!isPrivilegedRole(auth.session.role)) {
    return { response: NextResponse.json({ error: "Forbidden: administrators and HR only" }, { status: 403 }) };
  }
  return auth;
}
