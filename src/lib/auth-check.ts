import { NextRequest, NextResponse } from "next/server";
import { readSession, SessionData } from "@/lib/session";

const PRIVILEGED_ROLES = ["administrator", "hr_director"];

export function isPrivilegedRole(role: string | undefined | null): boolean {
  return !!role && PRIVILEGED_ROLES.includes(role);
}

/**
 * Deny by default: access is granted only when the request carries a valid
 * server-issued session whose role is administrator or hr_director.
 *
 * The second parameter is kept so existing call sites still compile, but it is
 * ignored: a role sent by the client (body or header) is never trusted.
 */
export function isAuthorizedAdminOrHr(req: NextRequest, _clientRole?: string): boolean {
  return isPrivilegedRole(readSession(req)?.role);
}

/** Returns the session, or a 401 response to return from the handler. */
export function requireSession(req: NextRequest): { session: SessionData } | { response: NextResponse } {
  const session = readSession(req);
  if (!session) {
    return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }
  return { session };
}
