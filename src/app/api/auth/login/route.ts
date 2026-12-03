import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employeePublicSelect } from "@/lib/employee-fields";
import { hashPassword, verifyPassword, matchesLegacyPlaintext, isHashed } from "@/lib/password";
import { setSessionCookie } from "@/lib/session";
import {
  clearThrottle,
  lockRemainingSeconds,
  registerFailure,
  serializeByAccount,
  LOCK_MS,
  MAX_LOGIN_ATTEMPTS,
} from "@/lib/login-throttle";
import { recordAudit } from "@/lib/audit";

const INVALID_CREDENTIALS = "Invalid email or password.";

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    // One attempt at a time per account, so parallel guesses cannot beat the limit.
    return await serializeByAccount(email, async () => {
      // Locked accounts refuse even the correct password, otherwise guessing would just continue.
      const remaining = await lockRemainingSeconds(email);
      if (remaining > 0) return lockedResponse(remaining);

      // Only known accounts are logged: unknown emails would let anyone fill the audit log with junk.
      const failed = async (userId?: number) => {
        const { attempts, lockedNow } = await registerFailure(email);
        if (userId) {
          await recordAudit({ id: userId }, "login.failed", "employee", userId, { attempts, maxAttempts: MAX_LOGIN_ATTEMPTS });
          if (lockedNow) await recordAudit({ id: userId }, "login.locked", "employee", userId);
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

      if (!valid) return failed(user.id);

      await clearThrottle(email);
      await recordAudit({ id: user.id, name: user.name }, "login.success", "employee", user.id);

      // Never return the password (hash) to the client
      const { password: _password, ...userSafe } = user;

      const res = NextResponse.json({
        success: true,
        user: userSafe,
        message: `Welcome back, ${user.name}!`,
    });
    setSessionCookie(res, user.id, user.role);
    return res;
    });
  } catch (error: unknown) {
    console.error("Login failed:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
