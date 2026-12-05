import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-check";
import { listSessions, revokeAllSessions } from "@/lib/sessions";
import { recordAudit } from "@/lib/audit";

/** The caller's own sessions (devices and browsers signed in), newest activity first; `current` marks this one. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    return NextResponse.json({ sessions: await listSessions(session.uid, session.sessionId) });
  } catch (error: unknown) {
    logger.error("Error listing sessions", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Ends every other session of the caller ("sign out everywhere else"); this one stays. */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    const revoked = await revokeAllSessions(session.uid, session.sessionId);
    if (revoked > 0) await recordAudit(session, "session.revoked_all", "employee", session.uid, { reason: "self", count: revoked });
    return NextResponse.json({ revoked });
  } catch (error: unknown) {
    logger.error("Error revoking sessions", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
