import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { clearSessionCookie, readSession, SessionData } from "@/lib/session";
import { findActiveSession } from "@/lib/sessions";
import { isCatalogEditorRole, isPrivilegedRole } from "@/lib/roles";

export { isPrivilegedRole };

/**
 * Authentication and authorization helpers of the API handlers.
 *
 * requireSession is the only way a handler learns who the caller is; the require* / isAuthorized* functions below add a
 * role check on top of it: "privileged" is administrator, HR and HR Development (isPrivilegedRole), "catalog editor" is
 * administrator and HR Development, and "administrator" is the administrator alone. The role always comes from the database.
 */

/**
 * Returns the caller's session, or a 401 response to return from the handler.
 *
 * The signed cookie only proves who the caller is. The role is read from the database on every
 * request, so a demoted or deleted user loses access immediately instead of when the cookie expires.
 * A role sent by the client (body or header) is never read.
 * The session must also still exist on the server (see sessions.ts), so a revoked one gets 401 at once.
 * An account with a temporary password gets 403 PASSWORD_CHANGE_REQUIRED here unless the caller
 * passes allowPasswordChange.
 */
export async function requireSession(
  req: NextRequest,
  options: { allowPasswordChange?: boolean } = {}
): Promise<{ session: SessionData } | { response: NextResponse }> {
  const cookie = readSession(req);
  if (!cookie) {
    return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }

  // The cookie only counts while its session is still on the server: revoking it ends it at once.
  const sessionId = await findActiveSession(cookie.sid, cookie.uid);
  if (sessionId === null) {
    const response = NextResponse.json({ error: "Authentication required" }, { status: 401 });
    clearSessionCookie(response);
    return { response };
  }

  const [user] = await db
    .select({ role: employees.role, mustChangePassword: employees.mustChangePassword, deactivatedAt: employees.deactivatedAt })
    .from(employees)
    .where(eq(employees.id, cookie.uid));

  // Switched off by the identity provider: out at once, even if a session row survived.
  if (!user || user.deactivatedAt !== null) {
    const response = NextResponse.json({ error: "Authentication required" }, { status: 401 });
    clearSessionCookie(response);
    return { response };
  }

  // After a temporary password nothing works until the person has chosen their own; only the
  // endpoints that do that opt in with allowPasswordChange.
  if (user.mustChangePassword && !options.allowPasswordChange) {
    return {
      response: NextResponse.json(
        { error: "Password change required", code: "PASSWORD_CHANGE_REQUIRED" },
        { status: 403 }
      ),
    };
  }

  return { session: { ...cookie, sessionId, role: user.role, mustChangePassword: user.mustChangePassword } };
}

/** Deny by default: true only for a signed-in user who is currently a privileged role: administrator, HR or HR Development. */
export async function isAuthorizedAdminOrHr(req: NextRequest): Promise<boolean> {
  const auth = await requireSession(req);
  return "session" in auth && isPrivilegedRole(auth.session.role);
}

/**
 * Like requireSession, but also demands a privileged role: administrator, HR or HR Development (403 otherwise).
 * For endpoints behind the sections only these roles can open: analytics, competency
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

/** Deny by default: true only for a signed-in user who is currently an administrator (HR and HR Development do not count). */
export async function isAuthorizedAdministrator(req: NextRequest): Promise<boolean> {
  const auth = await requireSession(req);
  return "session" in auth && auth.session.role === "administrator";
}

/**
 * Like requireSession, but also demands an administrator (403 otherwise).
 * For endpoints behind the parts of the Administration section that HR Development and HR do not have: settings, audit log, identity provider
 * status, notification jobs, and the catalogs managed there (departments, competencies, blueprints, target roles).
 */
export async function requireAdministrator(
  req: NextRequest
): Promise<{ session: SessionData } | { response: NextResponse }> {
  const auth = await requireSession(req);
  if ("response" in auth) return auth;
  if (auth.session.role !== "administrator") {
    return { response: NextResponse.json({ error: "Forbidden: administrators only" }, { status: 403 }) };
  }
  return auth;
}

/** Deny by default: true only for a signed-in administrator or HR Development (the catalogs of the Administration section). */
export async function isAuthorizedCatalogEditor(req: NextRequest): Promise<boolean> {
  const auth = await requireSession(req);
  return "session" in auth && isCatalogEditorRole(auth.session.role);
}

/**
 * Like requireSession, but also demands an administrator or HR Development (403 otherwise).
 * For reading what only the catalog editors need (target roles and benchmarks).
 */
export async function requireCatalogEditor(
  req: NextRequest
): Promise<{ session: SessionData } | { response: NextResponse }> {
  const auth = await requireSession(req);
  if ("response" in auth) return auth;
  if (!isCatalogEditorRole(auth.session.role)) {
    return { response: NextResponse.json({ error: "Forbidden: administrators and HR Development only" }, { status: 403 }) };
  }
  return auth;
}
