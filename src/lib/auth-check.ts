import { NextRequest, NextResponse } from "next/server";
import { readSession, SessionData } from "@/lib/session";

const PRIVILEGED_ROLES = ["administrator", "hr_director"];

export function isPrivilegedRole(role: string | undefined | null): boolean {
  return !!role && PRIVILEGED_ROLES.includes(role);
}

/**
 * Deny by default: access is granted only when the request carries a valid
 * server-issued session whose role is administrator or hr_director.
 * A role sent by the client (body or header) is never read.
 */
export function isAuthorizedAdminOrHr(req: NextRequest): boolean {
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
