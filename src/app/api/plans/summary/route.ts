import { NextRequest, NextResponse } from "next/server";
import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { departments, developmentPlans, employees, planGoals } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { parsePlanFilters, planListConditions } from "@/lib/plan-list";

/**
 * GET /api/plans/summary — the totals behind the figures at the top of the plans page, for the same plans and the same
 * filters as GET /api/plans (`departmentId`, `status`, `employeeId`, `search`), worked out in the database, so they do not
 * depend on which page of the list is on screen.
 *
 * Access: any signed-in user, for the plans they may view.
 * Returns: 200 `{ total, active, completed, avgCompletion, budgetSpent }`: how many plans match, how many are in progress or
 * under review, how many are completed, the average completion (whole percent, the same figure the list gives each plan),
 * and the budget spent in total.
 * Errors: 400 when `departmentId` or `employeeId` is not a number; 401; 403 `PASSWORD_CHANGE_REQUIRED`; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;

    const filters = parsePlanFilters(new URL(req.url).searchParams);
    if ("problem" in filters) return NextResponse.json({ error: filters.problem }, { status: 400 });

    const goalAgg = db
      .select({
        planId: planGoals.planId,
        total: count().as("goal_total"),
        completed: sql<number>`SUM(CASE WHEN ${planGoals.status} = 'completed' THEN 1 ELSE 0 END)`.as("goal_completed"),
      })
      .from(planGoals)
      .groupBy(planGoals.planId)
      .as("goal_agg");

    const [row] = await db
      .select({
        total: count(),
        active: sql<number>`COALESCE(SUM(CASE WHEN ${developmentPlans.status} IN ('in_progress', 'under_review') THEN 1 ELSE 0 END), 0)`.mapWith(Number),
        completed: sql<number>`COALESCE(SUM(CASE WHEN ${developmentPlans.status} = 'completed' THEN 1 ELSE 0 END), 0)`.mapWith(Number),
        avgCompletion: sql<number>`COALESCE(ROUND(AVG(CASE WHEN ${goalAgg.total} > 0 THEN ROUND(${goalAgg.completed} / ${goalAgg.total} * 100) ELSE ${developmentPlans.completionPercentage} END)), 0)`.mapWith(Number),
        budgetSpent: sql<number>`COALESCE(SUM(${developmentPlans.budgetSpent}), 0)`.mapWith(Number),
      })
      .from(developmentPlans)
      .innerJoin(employees, eq(developmentPlans.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(goalAgg, eq(goalAgg.planId, developmentPlans.id))
      .where(and(...planListConditions(auth.session, filters)));

    return NextResponse.json(row);
  } catch (error: unknown) {
    logger.error("Error summarizing plans", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
