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
