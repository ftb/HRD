import { NextRequest, NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { developmentPlans, employees, planGoals, planKeyResults, planObjectives } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { goalResource, objectiveResource, planColumns, planResource } from "@/lib/api-v1";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/plans/{id} — one plan with its goals and its objectives (with key results).
 *
 * Access: API key with the `plans:read` scope.
 * Returns: 200, `{ data: plan }` with `goals` and `objectives` added to the summary of the list.
 * Errors: 401; 403 scope missing; 404 no such plan; 429; 500.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticateApiKey(req, "plans:read");
  if ("response" in auth) return auth.response;
  try {
    const { id: raw } = await context.params;
    if (!/^\d+$/.test(raw)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const id = Number(raw);
    const [plan] = await db.select(planColumns).from(developmentPlans).innerJoin(employees, eq(developmentPlans.employeeId, employees.id)).where(eq(developmentPlans.id, id));
    if (!plan) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const goals = await db.select().from(planGoals).where(eq(planGoals.planId, id)).orderBy(asc(planGoals.id));
    const objectives = await db.select().from(planObjectives).where(eq(planObjectives.planId, id)).orderBy(asc(planObjectives.id));
    const keyResults = objectives.length
      ? await db.select().from(planKeyResults).where(inArray(planKeyResults.objectiveId, objectives.map((o) => o.id))).orderBy(asc(planKeyResults.id))
      : [];
    return NextResponse.json({
      data: {
        ...planResource(plan),
        goals: goals.map(goalResource),
        objectives: objectives.map((o) => objectiveResource(o, keyResults.filter((k) => k.objectiveId === o.id))),
      },
    });
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/plans/{id}", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
