import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { requirePrivileged } from "@/lib/auth-check";
import { canSetPasswordOf } from "@/lib/employee-fields";
import { listSessions, revokeAllSessions } from "@/lib/sessions";
import { recordAudit } from "@/lib/audit";

/** Same rule as the password reset: an administrator for anyone, HR for people who are not administrators or HR. */
async function authorize(req: NextRequest, idParam: string) {
  const auth = await requirePrivileged(req);
  if ("response" in auth) return { response: auth.response };
  const employeeId = parseInt(idParam, 10);
  if (Number.isNaN(employeeId)) return { response: NextResponse.json({ error: "Invalid employee id" }, { status: 400 }) };
  const [target] = await db.select({ id: employees.id, role: employees.role }).from(employees).where(eq(employees.id, employeeId));
  if (!target) return { response: NextResponse.json({ error: "Employee not found" }, { status: 404 }) };
  if (!canSetPasswordOf(auth.session, target)) {
    return { response: NextResponse.json({ error: "Forbidden: only an administrator can manage these sessions" }, { status: 403 }) };
  }
  return { session: auth.session, employeeId };
}

/** The sessions of an employee, for HR and administrators. */
/**
 * GET /api/employees/{id}/sessions — the person's sessions.
 *
 * Access: administrators for anyone; HR and HR Development only for people who are not administrators, HR or
 * HR Development (canSetPasswordOf); others get 403.
 * Path: `id` — the employee id.
 * Returns: 200, `{ sessions }` (listSessions).
 * Errors: 400 invalid id; 401 not signed in; 403 not allowed; 404 no such employee; 500 unexpected failure.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const a = await authorize(req, (await context.params).id);
    if ("response" in a) return a.response;
    return NextResponse.json({ sessions: await listSessions(a.employeeId) });
  } catch (error: unknown) {
    logger.error("Error listing sessions", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Signs the employee out everywhere, at once. */
/**
 * DELETE /api/employees/{id}/sessions — signs the person out everywhere.
 *
 * Access: same as GET (an administrator for anyone, HR and HR Development for people outside those roles).
 * Path: `id` — the employee id.
 * Effects: revokes all the person's sessions; audit `session.revoked_all` (reason `by_admin`, with the count).
 * Returns: 200, `{ revoked }` — how many sessions were ended.
 * Errors: 400 invalid id; 401 not signed in; 403 not allowed; 404 no such employee; 500 unexpected failure.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const a = await authorize(req, (await context.params).id);
    if ("response" in a) return a.response;
    const revoked = await revokeAllSessions(a.employeeId);
    await recordAudit(a.session, "session.revoked_all", "employee", a.employeeId, { reason: "by_admin", count: revoked });
    return NextResponse.json({ revoked });
  } catch (error: unknown) {
    logger.error("Error revoking sessions", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
