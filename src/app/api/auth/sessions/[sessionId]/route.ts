import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-check";
import { revokeSession } from "@/lib/sessions";
import { clearSessionCookie } from "@/lib/session";
import { recordAudit } from "@/lib/audit";

/**
 * Ends one of the caller's own sessions at once. If it is the current one, the cookie is cleared too (it is a sign-out).
 *
 * Access: any signed-in user, also one with a temporary password (requireSession with allowPasswordChange).
 * Path: sessionId — numeric id of one of the caller's own sessions.
 * Effects: audit "session.revoked".
 * Returns: 200 { success: true, current } — `current` is true when it was the session making the request.
 * Errors: 400 invalid id; 401; 404 when the id is not one of the caller's sessions; 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ sessionId: string }> }) {
  try {
    const auth = await requireSession(req, { allowPasswordChange: true });
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const sessionId = parseInt((await context.params).sessionId, 10);
    if (Number.isNaN(sessionId)) return NextResponse.json({ error: "Invalid session id" }, { status: 400 });

    // Looked up with the caller's own id: someone else's session id is just "not found".
    if (!(await revokeSession(session.uid, sessionId))) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    await recordAudit(session, "session.revoked", "employee", session.uid, { sessionId, own: true });

    const res = NextResponse.json({ success: true, current: sessionId === session.sessionId });
    if (sessionId === session.sessionId) clearSessionCookie(res);
    return res;
  } catch (error: unknown) {
    logger.error("Error revoking session", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
