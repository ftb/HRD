import { logger } from "@/lib/logger";
import { GOAL_PROBLEM_MESSAGES, checkGoalResource } from "@/lib/self-learning";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { planGoals, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth-check";
import { getEmployeeRef } from "@/lib/employee-fields";
import { PLAN_REVIEW_REQUIRED_MESSAGE, planPermissions } from "@/lib/plan-permissions";
import type { PlanPermissions } from "@/types";
import { SessionData } from "@/lib/session";
import { checkGoalKeyResult } from "@/lib/okr-access";

/** Resolves the goal and the caller's permissions on its plan; returns a response when the plan is not visible. */
async function authorizeGoal(
  session: SessionData,
  goalId: number
): Promise<{ existing: typeof planGoals.$inferSelect; perms: PlanPermissions } | { response: NextResponse }> {
  if (Number.isNaN(goalId)) {
    return { response: NextResponse.json({ error: "Invalid goal id" }, { status: 400 }) };
  }
  const [existing] = await db.select().from(planGoals).where(eq(planGoals.id, goalId));
  if (!existing) {
    return { response: NextResponse.json({ error: "Goal not found" }, { status: 404 }) };
  }
  const [plan] = await db
    .select({ employeeId: developmentPlans.employeeId, status: developmentPlans.status })
    .from(developmentPlans)
    .where(eq(developmentPlans.id, existing.planId));
  const owner = plan ? await getEmployeeRef(plan.employeeId) : null;
  const perms = owner && plan ? planPermissions(session, owner, plan.status) : null;
  if (!perms || !perms.canView) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { existing, perms };
}

/**
 * PATCH /api/goals/{id} — changes a goal (initiative) of a plan, then recalculates the plan's completion and spent budget.
 *
 * Access: signed-in, and the goal's plan must be visible to the caller (the owner, their manager, HR, HR Development,
 * administrators). The progress `status` can be set by whoever can update the progress (visible plan that is not
 * under review or completed, except for HR roles). Every other field is the plan itself: HR, HR Development and
 * administrators only, and only while the plan is a draft or under review.
 * Path: `id` — the goal id.
 * Body: any of `title, frameworkCategory, description, targetDate, status (not_started | in_progress | completed),
 * priority, successCriteria, evidenceNotes, estimatedHours, cost, resourceType, resourceCreator, resourceUrl,
 * keyResultId` (a key result of the same plan, or null to unlink). Category and resource are checked together with
 * what the goal already has; a category other than `self_learning` clears the resource.
 * Effects: plan `completionPercentage` (share of completed goals) and `budgetSpent` (sum of goal costs) are
 * recalculated; audit `goal.update`.
 * Returns: 200 with the updated goal.
 * Errors: 400 invalid goal id; 400 "Invalid status"; 400 `key_result_invalid`; 400 `category_invalid`,
 * `resource_type_invalid`, `resource_url_invalid`, `resource_too_long`; 404 goal not found; 403 plan not visible,
 * or the caller may only update progress, or progress cannot be updated now; 409 `plan_review_required`; 401,
 * 403 `PASSWORD_CHANGE_REQUIRED`; 500 (also for a request body that is not valid JSON).
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const goalId = parseInt(id, 10);

    const checked = await authorizeGoal(auth.session, goalId);
    if ("response" in checked) return checked.response;
    const { existing, perms } = checked;

    const body = await req.json();

    const allowed = [
      "title",
      "frameworkCategory",
      "description",
      "targetDate",
      "status",
      "priority",
      "successCriteria",
      "evidenceNotes",
      "estimatedHours",
      "cost",
      "resourceType",
      "resourceCreator",
      "resourceUrl",
      "keyResultId",
    ];

    const updateData: Record<string, any> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    // The progress level (status) can be changed by anyone who can see the plan; every other
    // goal field is part of the plan itself and is limited to administrators and HR.
    const needsEdit = Object.keys(updateData).some((k) => k !== "status");
    if (needsEdit && perms.needsReviewToEdit) {
      return NextResponse.json({ error: PLAN_REVIEW_REQUIRED_MESSAGE, code: "plan_review_required" }, { status: 409 });
    }
    if (needsEdit && !perms.canEditPlan) {
      return NextResponse.json({ error: "Forbidden: you can only update the progress of a goal." }, { status: 403 });
    }
    if (updateData.status !== undefined && !perms.canUpdateProgress) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (updateData.status !== undefined && !["not_started", "in_progress", "completed"].includes(updateData.status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    if (updateData.keyResultId !== undefined) {
      const link = await checkGoalKeyResult(updateData.keyResultId, existing.planId);
      if (!link.ok) return NextResponse.json({ error: link.error, code: "key_result_invalid" }, { status: 400 });
      updateData.keyResultId = link.keyResultId;
    }

    // Category and resource are checked as a whole, against what the initiative already has.
    const touchesResource = ["frameworkCategory", "resourceType", "resourceCreator", "resourceUrl"].some((k) => updateData[k] !== undefined);
    if (touchesResource) {
      const checkedResource = checkGoalResource({
        frameworkCategory: updateData.frameworkCategory ?? existing.frameworkCategory,
        resourceType: updateData.resourceType !== undefined ? updateData.resourceType : existing.resourceType,
        resourceCreator: updateData.resourceCreator !== undefined ? updateData.resourceCreator : existing.resourceCreator,
        resourceUrl: updateData.resourceUrl !== undefined ? updateData.resourceUrl : existing.resourceUrl,
      });
      if ("problem" in checkedResource) {
        return NextResponse.json({ error: GOAL_PROBLEM_MESSAGES[checkedResource.problem], code: checkedResource.problem }, { status: 400 });
      }
      Object.assign(updateData, checkedResource.resource);
    }

    await db
      .update(planGoals)
      .set(updateData)
      .where(eq(planGoals.id, goalId));

    const [updated] = await db
      .select()
      .from(planGoals)
      .where(eq(planGoals.id, goalId));

    // Recalculate plan completion percentage & budget
    const planId = existing.planId;
    const allGoals = await db.select().from(planGoals).where(eq(planGoals.planId, planId));
    const completed = allGoals.filter((g) => g.status === "completed").length;
    const completionPct = allGoals.length > 0 ? Math.round((completed / allGoals.length) * 100) : 0;
    const totalSpent = allGoals.reduce((sum, g) => sum + (g.cost || 0), 0);

    // If all completed, can auto-suggest status
    await db
      .update(developmentPlans)
      .set({
        completionPercentage: completionPct,
        budgetSpent: totalSpent,
        updatedAt: new Date(),
      })
      .where(eq(developmentPlans.id, planId));

    await recordAudit(auth.session, "goal.update", "goal", goalId, { planId, status: updated?.status });
    return NextResponse.json(updated);
  } catch (error: unknown) {
    logger.error("Error updating goal", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/goals/{id} — deletes a goal and recalculates the plan's completion and spent budget.
 *
 * Access: signed-in; the plan must be visible and editable: HR, HR Development and administrators while the plan is a
 * draft or under review.
 * Path: `id` — the goal id.
 * Effects: audit `goal.delete`; plan `completionPercentage` and `budgetSpent` recalculated.
 * Returns: 200 `{ success: true, message: "Goal deleted" }`.
 * Errors: 400 invalid goal id; 404 goal not found; 403 plan not visible or not editable by the caller; 409
 * `plan_review_required`; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const goalId = parseInt(id, 10);

    // Deleting a goal changes the plan itself: administrators and HR only.
    const checked = await authorizeGoal(auth.session, goalId);
    if ("response" in checked) return checked.response;
    const { existing, perms } = checked;
    if (perms.needsReviewToEdit) {
      return NextResponse.json({ error: PLAN_REVIEW_REQUIRED_MESSAGE, code: "plan_review_required" }, { status: 409 });
    }
    if (!perms.canEditPlan) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const planId = existing.planId;
    await db.delete(planGoals).where(eq(planGoals.id, goalId));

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

    await recordAudit(auth.session, "goal.delete", "goal", goalId, { planId });
    return NextResponse.json({ success: true, message: "Goal deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting goal", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
