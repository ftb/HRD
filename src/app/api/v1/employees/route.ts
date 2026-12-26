import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gt, isNotNull, isNull, SQL } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { employeeColumns, employeeResource, pageOf, pageProblemResponse, parsePage } from "@/lib/api-v1";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/employees — the people, ordered by id, a page at a time.
 *
 * Access: API key with the `employees:read` scope.
 * Query: `limit` (1-200, default 50), `after` (the `nextAfter` of the previous page), `departmentId`, `active` (true: not
 * switched off by the identity provider; false: switched off).
 * Returns: 200, `{ data: [person], page: { limit, nextAfter } }`. A person has no password, CV or private contact data.
 * Errors: 400 invalid parameter; 401; 403 scope missing; 429; 500.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "employees:read");
  if ("response" in auth) return auth.response;
  try {
    const params = req.nextUrl.searchParams;
    const page = parsePage(params);
    if ("problem" in page) return pageProblemResponse(page.problem);

    const filters: SQL[] = [gt(employees.id, page.after)];
    const dept = params.get("departmentId");
    if (dept !== null) {
      if (!/^\d+$/.test(dept)) return NextResponse.json({ error: "departmentId must be a whole number", code: "department_invalid" }, { status: 400 });
      filters.push(eq(employees.departmentId, Number(dept)));
    }
    const active = params.get("active");
    if (active !== null) {
      if (active !== "true" && active !== "false") return NextResponse.json({ error: "active must be true or false", code: "active_invalid" }, { status: 400 });
      filters.push(active === "true" ? isNull(employees.deactivatedAt) : isNotNull(employees.deactivatedAt));
    }

    const rows = await db
      .select({ ...employeeColumns, departmentName: departments.name })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(and(...filters))
      .orderBy(asc(employees.id))
      .limit(page.limit + 1);
    return NextResponse.json(pageOf(rows.map((r) => ({ ...employeeResource(r, r.departmentName) })), page.limit));
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/employees", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
