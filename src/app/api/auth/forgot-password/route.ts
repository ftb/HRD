import { logger } from "@/lib/logger";
import { loadLanguageSettings } from "@/lib/language-settings";
import { effectiveLanguage } from "@/lib/languages";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, passwordResetTokens } from "@/db/schema";
import { getClientIp } from "@/lib/client-ip";
import {
  FORGOT_EMAIL_POLICY,
  FORGOT_IP_POLICY,
  lockRemainingSecondsFor,
  registerEventFor,
  serializeBy,
} from "@/lib/login-throttle";
import { passwordResetMail, sendMail } from "@/lib/mail";
import { recordAudit } from "@/lib/audit";
import { passwordAllowedFor } from "@/lib/auth-mode";
import { hashResetToken, RESET_TOKEN_TTL_MS } from "@/lib/password-reset";

/**
 * Starts a password recovery: emails a one-hour, single-use link to the address, if an account has it.
 * The answer is always the same 200, whether or not the address exists, is rate limited or the mail
 * failed, so the endpoint cannot be used to find out who has an account. Requests are limited to 3 per
 * address and 10 per IP address per hour (beyond that nothing is sent), so it cannot be used to flood a mailbox.
 *
 * Access: public. Body: { email }.
 * Effects: stores a hashed one-hour token (replacing any open one), sends the mail without waiting for it, audit
 * "password.reset_requested" or "password.reset_email_failed". Nothing happens for unknown or deactivated accounts or when passwords are off for the address.
 * Returns: 200 { success: true, message } in every case (errors are only logged).
 */
export async function POST(req: NextRequest) {
  const generic = NextResponse.json({
    success: true,
    message: "If an account exists for this email, a message with a reset link has been sent.",
  });

  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 255) return generic;
    // Single sign-on only: no passwords to recover (except for the local administrators).
    if (!passwordAllowedFor(email)) return generic;

    const ip = getClientIp(req.headers);

    await serializeBy("forgot-email", email, async () => {
      // Every request counts, known address or not, so the limit does not reveal which exist.
      const emailBlocked = (await lockRemainingSecondsFor("forgot-email", email)) > 0;
      const ipBlocked = ip ? (await lockRemainingSecondsFor("forgot-ip", ip)) > 0 : false;
      await registerEventFor("forgot-email", email, FORGOT_EMAIL_POLICY);
      if (ip) await registerEventFor("forgot-ip", ip, FORGOT_IP_POLICY);
      if (emailBlocked || ipBlocked) return;

      const [user] = await db
        .select({ id: employees.id, name: employees.name, email: employees.email, preferredLanguage: employees.preferredLanguage, deactivatedAt: employees.deactivatedAt })
        .from(employees)
        .where(eq(employees.email, email));
      if (!user || user.deactivatedAt !== null) return;

      const token = randomBytes(32).toString("base64url");
      // A new request replaces any link still open.
      await db.delete(passwordResetTokens).where(eq(passwordResetTokens.employeeId, user.id));
      await db.insert(passwordResetTokens).values({
        employeeId: user.id,
        tokenHash: hashResetToken(token),
        expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
      });

      const languages = await loadLanguageSettings();
      const mailLanguage = effectiveLanguage(user.preferredLanguage, languages.enabled, languages.defaultLanguage);

      // Not awaited: the answer takes the same time whether or not a message is sent.
      void sendMail(passwordResetMail(user.email, user.name, mailLanguage, token))
        .then(() => recordAudit({ id: user.id, name: user.name }, "password.reset_requested", "employee", user.id))
        .catch(async (err) => {
          logger.error("Password reset email failed", err);
          await recordAudit({ id: user.id, name: user.name }, "password.reset_email_failed", "employee", user.id);
        });
    });
  } catch (error: unknown) {
    logger.error("Forgot password failed", error);
  }
  return generic;
}
