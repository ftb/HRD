import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gt, SQL } from "drizzle-orm";
import { db } from "@/db";
import { developmentPlans, employees } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { pageOf, pageProblemResponse, parsePage, planColumns, planResource } from "@/lib/api-v1";
import { isPlanStatus } from "@/lib/plan-status";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/plans — the development plans, ordered by id, a page at a time.
 *
 * Access: API key with the `plans:read` scope.
 * Query: `limit`, `after` as in the other lists; `employeeId`; `status` (one of the plan statuses).
 * Returns: 200, `{ data: [plan], page }`. A plan is the summary (status, dates, budget, completion, signatures); its goals and
 * objectives are in GET /api/v1/plans/{id}. Strengths, areas for growth and review comments are never exposed.
 * Errors: 400 invalid parameter; 401; 403 scope missing; 429; 500.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "plans:read");
  if ("response" in auth) return auth.response;
  try {
    const params = req.nextUrl.searchParams;
    const page = parsePage(params);
    if ("problem" in page) return pageProblemResponse(page.problem);

    const filters: SQL[] = [gt(developmentPlans.id, page.after)];
    const emp = params.get("employeeId");
    if (emp !== null) {
      if (!/^\d+$/.test(emp)) return NextResponse.json({ error: "employeeId must be a whole number", code: "employee_invalid" }, { status: 400 });
      filters.push(eq(developmentPlans.employeeId, Number(emp)));
    }
    const status = params.get("status");
    if (status !== null) {
      if (!isPlanStatus(status)) return NextResponse.json({ error: "Unknown status", code: "status_invalid" }, { status: 400 });
      filters.push(eq(developmentPlans.status, status));
    }

    const rows = await db
      .select(planColumns)
      .from(developmentPlans)
      .innerJoin(employees, eq(developmentPlans.employeeId, employees.id))
      .where(and(...filters))
      .orderBy(asc(developmentPlans.id))
      .limit(page.limit + 1);
    return NextResponse.json(pageOf(rows.map(planResource), page.limit));
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/plans", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
