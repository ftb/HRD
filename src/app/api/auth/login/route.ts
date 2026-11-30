import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employeePublicSelect } from "@/lib/employee-fields";
import { hashPassword, verifyPassword, matchesLegacyPlaintext, isHashed } from "@/lib/password";
import { setSessionCookie } from "@/lib/session";

const INVALID_CREDENTIALS = "Invalid email or password.";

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

    const [user] = await db
      .select({ ...employeePublicSelect, password: employees.password })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.email, email));

    if (!user) {
      dummyHash ??= hashPassword("not-a-real-password");
      await verifyPassword(password, await dummyHash);
      return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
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

    if (!valid) {
      return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
    }

    // Never return the password (hash) to the client
    const { password: _password, ...userSafe } = user;

    const res = NextResponse.json({
      success: true,
      user: userSafe,
      message: `Welcome back, ${user.name}!`,
    });
    setSessionCookie(res, user.id, user.role);
    return res;
  } catch (error: unknown) {
    console.error("Login failed:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
