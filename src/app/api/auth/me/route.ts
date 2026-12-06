import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employeePublicSelect } from "@/lib/employee-fields";
import { readSession, clearSessionCookie } from "@/lib/session";
import { findActiveSession } from "@/lib/sessions";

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
