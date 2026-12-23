import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { planGoals, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";
import { EDITABLE_PLAN_STATUSES, PLAN_REVIEW_REQUIRED_MESSAGE } from "@/lib/plan-permissions";
import { GOAL_PROBLEM_MESSAGES, checkGoalResource } from "@/lib/self-learning";
import { checkGoalKeyResult } from "@/lib/okr-access";

/**
 * POST /api/plans/{id}/goals — adds a goal (initiative) to a plan, then recalculates the plan's completion and spent budget.
 *
 * Access: administrators, HR and HR Development only (`isAuthorizedAdminOrHr`), and only while the plan is a draft or
 * under review. Authorisation is checked after the body is read.
 * Path: `id` — the plan id.
 * Body: `{ title (required), frameworkCategory (default experiential_70), description, targetDate, status (default
 * not_started), priority (default medium), successCriteria, evidenceNotes, estimatedHours (default 10), cost (default 0),
 * resourceType, resourceCreator, resourceUrl, keyResultId }`. Resource fields are kept only for the `self_learning`
 * category; `keyResultId` must be a key result of the same plan.
 * Effects: plan `completionPercentage` and `budgetSpent` recalculated; audit `goal.create`.
 * Returns: 201 with the created goal.
 * Errors: 403 not an administrator / HR role; 400 "Goal title is required"; 404 plan not found (also for a
 * non-numeric id); 409 `plan_review_required`; 400 `category_invalid`, `resource_type_invalid`,
 * `resource_url_invalid`, `resource_too_long`; 400 `key_result_invalid`; 500 (also for a body that is not valid JSON).
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);
    const body = await req.json();

    const {
      title,
      frameworkCategory = "experiential_70",
      description = "",
      targetDate = "",
      status = "not_started",
      priority = "medium",
      successCriteria = "",
      evidenceNotes = "",
      estimatedHours = 10,
      cost = 0,
    } = body;

    // RBAC: only admin and hr can insert development plan goals
    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can add development plan milestones." },
        { status: 403 }
      );
    }

    if (!title) {
      return NextResponse.json({ error: "Goal title is required" }, { status: 400 });
    }

    // Goals are part of the plan itself: a started plan has to be put under review first.
    const [plan] = Number.isNaN(planId) ? [] : await db.select({ status: developmentPlans.status }).from(developmentPlans).where(eq(developmentPlans.id, planId));
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    if (!(EDITABLE_PLAN_STATUSES as readonly string[]).includes(plan.status)) {
      return NextResponse.json({ error: PLAN_REVIEW_REQUIRED_MESSAGE, code: "plan_review_required" }, { status: 409 });
    }

    const checked = checkGoalResource({
      frameworkCategory,
      resourceType: body.resourceType,
      resourceCreator: body.resourceCreator,
      resourceUrl: body.resourceUrl,
    });
    if ("problem" in checked) {
      return NextResponse.json({ error: GOAL_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    }

    let keyResultId: number | null = null;
    if (body.keyResultId !== undefined) {
      const link = await checkGoalKeyResult(body.keyResultId, planId);
      if (!link.ok) return NextResponse.json({ error: link.error, code: "key_result_invalid" }, { status: 400 });
      keyResultId = link.keyResultId;
    }

    const newGoal = await insertReturning(planGoals, {
        planId,
        title,
        frameworkCategory,
        ...checked.resource,
        keyResultId,
        description,
        targetDate: targetDate || null,
        status,
        priority,
        successCriteria,
        evidenceNotes,
        estimatedHours: Number(estimatedHours) || 0,
        cost: Number(cost) || 0,
      });

    // Recalculate plan completion percentage
    const allGoals = await db.select().from(planGoals).where(eq(planGoals.planId, planId));
    const completed = allGoals.filter((g) => g.status === "completed").length;
    const completionPct = allGoals.length > 0 ? Math.round((completed / allGoals.length) * 100) : 0;
    const totalSpent = allGoals.reduce((sum, g) => sum + (g.cost || 0), 0);

    await db
      .update(developmentPlans)
      .set({
        completionPercentage: completionPct,
        budgetSpent: totalSpent,
        updatedAt: new Date(),
      })
      .where(eq(developmentPlans.id, planId));

    await auditFromRequest(req, "goal.create", "goal", newGoal.id, { planId });
    return NextResponse.json(newGoal, { status: 201 });
  } catch (error: unknown) {
    logger.error("Error adding goal", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
