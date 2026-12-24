import { NextRequest, NextResponse } from "next/server";
import { isPrivilegedRole } from "@/lib/roles";
import { and, asc, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";

/**
 * The people whose 1:1 meetings the caller can open: a manager's direct reports; for HR and administrators anyone
 * (?q= searches by name, 50 at most); for everyone else, nobody (they open their own).
 *
 * GET /api/one-to-one/people
 *
 * Access: signed-in, module on. Managers get their direct reports; administrators, HR and HR Development get anyone;
 * employees get an empty list.
 * Query: `q` — name search (trimmed, max 100 characters); only for the HR roles, otherwise ignored.
 * Returns: 200 `[{ id, name, title, departmentName }]` ordered by name (managers: all the reports; HR roles: at most 50).
 * Errors: 403 `module_disabled`, 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("oneToOne");
    if (off) return off;
    const { session } = auth;
    const select = { id: employees.id, name: employees.name, title: employees.title, departmentName: departments.name };
    const base = db.select(select).from(employees).leftJoin(departments, eq(employees.departmentId, departments.id));
    if (session.role === "manager") {
      return NextResponse.json(await base.where(eq(employees.managerId, session.uid)).orderBy(asc(employees.name)));
    }
    if (isPrivilegedRole(session.role)) {
      const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
      const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
      return NextResponse.json(await (q ? base.where(and(like(employees.name, `%${escaped}%`))) : base).orderBy(asc(employees.name)).limit(50));
    }
    return NextResponse.json([]);
  } catch (error) {
    logger.error("Error listing people for 1:1 meetings", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
