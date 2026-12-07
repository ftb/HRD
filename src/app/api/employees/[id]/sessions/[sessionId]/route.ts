import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { requirePrivileged } from "@/lib/auth-check";
import { canSetPasswordOf } from "@/lib/employee-fields";
import { revokeSession } from "@/lib/sessions";
import { recordAudit } from "@/lib/audit";

/** Ends one session of an employee at once, for HR and administrators (same rule as the password reset). */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string; sessionId: string }> }) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const params = await context.params;
    const employeeId = parseInt(params.id, 10);
    const sessionId = parseInt(params.sessionId, 10);
    if (Number.isNaN(employeeId) || Number.isNaN(sessionId)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    const [target] = await db.select({ id: employees.id, role: employees.role }).from(employees).where(eq(employees.id, employeeId));
    if (!target) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    if (!canSetPasswordOf(session, target)) {
      return NextResponse.json({ error: "Forbidden: only an administrator can manage these sessions" }, { status: 403 });
    }

    if (!(await revokeSession(employeeId, sessionId))) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    await recordAudit(session, "session.revoked", "employee", employeeId, { sessionId, own: false });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Error revoking session", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
