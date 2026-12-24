import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employeePublicSelect } from "@/lib/employee-fields";
import { hashPassword, verifyPassword, matchesLegacyPlaintext, isHashed } from "@/lib/password";
import { setSessionCookie } from "@/lib/session";
import {
  clearThrottle,
  ipPolicy,
  lockRemainingSeconds,
  lockRemainingSecondsFor,
  registerEventFor,
  registerFailure,
  serializeBy,
  serializeByAccount,
  LOCK_MS,
  MAX_LOGIN_ATTEMPTS,
} from "@/lib/login-throttle";
import { getClientIp } from "@/lib/client-ip";
import { createSession } from "@/lib/sessions";
import { recordAudit } from "@/lib/audit";
import { passwordAllowedFor } from "@/lib/auth-mode";

const INVALID_CREDENTIALS = "Invalid email or password.";

// The 429 of a locked account or blocked address, with Retry-After and the wait in seconds.
function lockedResponse(retryAfterSeconds: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return NextResponse.json(
    {
      error: `Too many failed attempts. Sign-in is locked, try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      locked: true,
      retryAfterSeconds,
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

// Used to spend the same hashing time when the email does not exist.
let dummyHash: Promise<string> | null = null;

/**
 * POST /api/auth/login — signs in with email and password and opens a session.
 *
 * Access: public. Refused with 403 SSO_REQUIRED when passwords are turned off for that address (AUTH_MODE sso, except local administrators).
 * Body: { email, password } (email is trimmed and lowercased).
 * Effects: attempts are serialized and throttled per account and per IP address (lock after MAX_LOGIN_ATTEMPTS failures); audit
 * "login.success", "login.failed", "login.locked", "login.ip_blocked"; a legacy plaintext password is re-stored as a hash;
 * the session cookie is set. Unknown emails take the same hashing time and are not audited.
 * Returns: 200 { success, user, message } (user without the password).
 * Errors: 400 missing email or password; 401 wrong credentials or a deactivated account (same message); 403 SSO_REQUIRED;
 * 429 { locked, retryAfterSeconds } while locked; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    // With single sign-on only, passwords work for the local administrators alone. The answer is the same for every
    // other address, existing or not, so it tells nothing about who has an account.
    if (!passwordAllowedFor(email)) {
      return NextResponse.json({ error: "Password sign-in is turned off. Use single sign-on.", code: "SSO_REQUIRED" }, { status: 403 });
    }

    // One attempt at a time per IP address and per account, so parallel guesses cannot beat the limits.
    const ip = getClientIp(req.headers);
    const inIpQueue = <T,>(task: () => Promise<T>) => (ip ? serializeBy("ip", ip, task) : task());

    return await inIpQueue(() => serializeByAccount(email, async () => {
      // Locked accounts and blocked addresses refuse even the correct password, otherwise guessing would just continue.
      const remaining = Math.max(
        await lockRemainingSeconds(email),
        ip ? await lockRemainingSecondsFor("ip", ip) : 0
      );
      if (remaining > 0) return lockedResponse(remaining);

      // Only known accounts are logged: unknown emails would let anyone fill the audit log with junk.
      const failed = async (userId?: number) => {
        const { attempts, lockedNow: accountLocked } = await registerFailure(email);
        // The address is counted too: guessing across many accounts from one place ends in a block.
        const ipResult = ip ? await registerEventFor("ip", ip, ipPolicy()) : null;
        const lockedNow = accountLocked || !!ipResult?.lockedNow;
        if (ipResult?.lockedNow) await recordAudit(null, "login.ip_blocked", "ip", null, { ip, failures: ipResult.attempts });
        if (userId) {
          await recordAudit({ id: userId }, "login.failed", "employee", userId, { attempts, maxAttempts: MAX_LOGIN_ATTEMPTS });
          if (accountLocked) await recordAudit({ id: userId }, "login.locked", "employee", userId);
        }
        return lockedNow ? lockedResponse(LOCK_MS / 1000) : NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
      };

      const [user] = await db
        .select({ ...employeePublicSelect, password: employees.password })
        .from(employees)
        .leftJoin(departments, eq(employees.departmentId, departments.id))
        .where(eq(employees.email, email));

      if (!user) {
        dummyHash ??= hashPassword("not-a-real-password");
        await verifyPassword(password, await dummyHash);
        return failed();
      }

      let valid = false;
      if (isHashed(user.password)) {
        valid = await verifyPassword(password, user.password);
      } else if (matchesLegacyPlaintext(password, user.password)) {
        // Row from before password hashing: accept once, then store a hash.
        valid = true;
        await db
          .update(employees)
          .set({ password: await hashPassword(password) })
          .where(eq(employees.id, user.id));
      }

      // A person switched off by the identity provider cannot sign in, with the right password either.
      if (!valid || user.deactivatedAt !== null) return failed(user.id);

      await clearThrottle(email);
      await recordAudit({ id: user.id, name: user.name }, "login.success", "employee", user.id);

      // Never return the password (hash) to the client
      const { password: _password, ...userSafe } = user;

      const res = NextResponse.json({
        success: true,
        user: userSafe,
        message: `Welcome back, ${user.name}!`,
      });
      setSessionCookie(res, user.id, user.role, await createSession(user.id, req.headers));
      return res;
    }));
  } catch (error: unknown) {
    logger.error("Login failed", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
