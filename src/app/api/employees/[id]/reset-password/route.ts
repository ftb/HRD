import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { requirePrivileged } from "@/lib/auth-check";
import { canSetPasswordOf } from "@/lib/employee-fields";
import { hashPassword } from "@/lib/password";
import { clearThrottle } from "@/lib/login-throttle";
import { recordAudit } from "@/lib/audit";
import { revokeAllSessions } from "@/lib/sessions";
import { passwordAllowedFor } from "@/lib/auth-mode";

/**
 * Password recovery without email: an administrator (for anyone) or an HR director (for people who are
 * not administrators or HR) sets a new temporary password, shown once in the response, and the sign-in
 * lock of that account is lifted. The person must choose their own password at the next sign-in.
 */
/**
 * POST /api/employees/{id}/reset-password — sets a new temporary password for someone who cannot sign in.
 *
 * Access: administrators for anyone; HR and HR Development only for people who are not administrators, HR or
 * HR Development (canSetPasswordOf); others get 403.
 * Path: `id` — the employee id. No body.
 * Effects: stores a random temporary password (hashed) and marks it to be changed at the next sign-in, lifts the
 * sign-in lock, ends all the person's sessions, and writes the audit entry `employee.password_reset`.
 * Returns: 200, `{ temporaryPassword }` — shown only in this response.
 * Errors: 400 invalid id; 401 not signed in; 403 not allowed; 404 no such employee; 409 `SSO_ONLY` when the account
 * signs in through single sign-on; 500 unexpected failure.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    if (Number.isNaN(employeeId)) {
      return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    }

    const [target] = await db
      .select({ id: employees.id, email: employees.email, role: employees.role })
      .from(employees)
      .where(eq(employees.id, employeeId));
    if (!target) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

    if (!canSetPasswordOf(session, target)) {
      return NextResponse.json({ error: "Forbidden: only an administrator can reset this password" }, { status: 403 });
    }

    if (!passwordAllowedFor(target.email)) {
      return NextResponse.json({ error: "Passwords are managed by single sign-on for this account.", code: "SSO_ONLY" }, { status: 409 });
    }

    const temporaryPassword = randomBytes(12).toString("base64url");
    await db
      .update(employees)
      .set({ password: await hashPassword(temporaryPassword), mustChangePassword: true })
      .where(eq(employees.id, employeeId));
    await clearThrottle(target.email);
    await recordAudit(session, "employee.password_reset", "employee", employeeId);
    // Whoever was signed in with the old password is signed out at once.
    await revokeAllSessions(employeeId);

    return NextResponse.json({ temporaryPassword });
  } catch (error: unknown) {
    logger.error("Error resetting password", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
