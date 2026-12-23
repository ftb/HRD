import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, passwordResetTokens } from "@/db/schema";
import { hashPassword } from "@/lib/password";
import { clearThrottle } from "@/lib/login-throttle";
import { recordAudit } from "@/lib/audit";
import { revokeAllSessions } from "@/lib/sessions";
import { passwordAllowedFor } from "@/lib/auth-mode";
import { hashResetToken } from "@/lib/password-reset";

// One message for every reason a link fails, so it tells nothing about accounts or tokens.
const INVALID = "This reset link is invalid or has expired. Ask for a new one.";

/**
 * Sets a new password with the token from the recovery email. The token works once and for one hour;
 * it is consumed in the same transaction that changes the password, so two parallel requests cannot both use it.
 * The sign-in lock of the account is lifted and the temporary-password flag cleared.
 *
 * Access: public (the token is the credential). Body: { token, password } — password at least 8 characters.
 * Effects: audit "password.reset_by_email"; clears the sign-in throttle of the address; ends every session of the person.
 * Returns: 200 { success: true }.
 * Errors: 400 for a missing, unknown, used or expired token, a deactivated account, or an address that may no longer use passwords
 * (one message for all), or a password under 8 characters; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!token) return NextResponse.json({ error: INVALID }, { status: 400 });
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);
    const tokenHash = hashResetToken(token);

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(passwordResetTokens)
        .where(eq(passwordResetTokens.tokenHash, tokenHash))
        .for("update");
      if (!row || row.expiresAt < Date.now()) return null;

      // A link issued before single sign-on was turned on, or for an account that has since been switched off, is worthless.
      const [owner] = await tx
        .select({ email: employees.email, deactivatedAt: employees.deactivatedAt })
        .from(employees)
        .where(eq(employees.id, row.employeeId));
      if (!owner || owner.deactivatedAt !== null || !passwordAllowedFor(owner.email)) return null;

      // Deleting every token of the employee consumes this one and any other still open.
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.employeeId, row.employeeId));
      await tx
        .update(employees)
        .set({ password: passwordHash, mustChangePassword: false })
        .where(eq(employees.id, row.employeeId));
      const [user] = await tx
        .select({ id: employees.id, name: employees.name, email: employees.email })
        .from(employees)
        .where(eq(employees.id, row.employeeId));
      return user ?? null;
    });

    if (!result) return NextResponse.json({ error: INVALID }, { status: 400 });

    await clearThrottle(result.email);
    // If someone else had the old password and was signed in, that sign-in ends now.
    await revokeAllSessions(result.id);
    await recordAudit({ id: result.id, name: result.name }, "password.reset_by_email", "employee", result.id);
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Password reset failed", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
