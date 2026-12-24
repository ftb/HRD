import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employeePublicSelect } from "@/lib/employee-fields";
import { readSession, clearSessionCookie } from "@/lib/session";
import { findActiveSession } from "@/lib/sessions";

/**
 * GET /api/auth/me — who is signed in: the current employee, without the password.
 *
 * Access: any signed-in user, including one who must still change a temporary password (it does not use requireSession).
 * Returns: 200 { user } (employee public fields plus the department).
 * Errors: 401 { error: "Not authenticated" } when there is no valid cookie, the server-side session is gone, the employee is
 * missing or was deactivated (the cookie is cleared in the last three cases); 500 on an internal error.
 */
export async function GET(req: NextRequest) {
  try {
    const session = readSession(req);
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    if ((await findActiveSession(session.sid, session.uid)) === null) {
      const res = NextResponse.json({ error: "Not authenticated" }, { status: 401 });
      clearSessionCookie(res);
      return res;
    }

    const [user] = await db
      .select(employeePublicSelect)
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, session.uid));

    if (!user || user.deactivatedAt !== null) {
      const res = NextResponse.json({ error: "Not authenticated" }, { status: 401 });
      clearSessionCookie(res);
      return res;
    }

    return NextResponse.json({ user });
  } catch (error: unknown) {
    logger.error("Session lookup failed", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
