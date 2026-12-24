import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { developmentPlans, planKeyResults, planObjectives } from "@/db/schema";
import { getEmployeeRef } from "@/lib/employee-fields";
import { PLAN_REVIEW_REQUIRED_MESSAGE, planPermissions } from "@/lib/plan-permissions";
import type { SessionData } from "@/lib/session";
import type { PlanPermissions } from "@/types";

/** The caller's permissions on a plan, or the response to send when the plan does not exist or may not be seen. */
export async function planAccess(session: SessionData, planId: number): Promise<{ planId: number; perms: PlanPermissions } | { response: NextResponse }> {
  if (!Number.isInteger(planId) || planId < 1) return { response: NextResponse.json({ error: "Invalid plan id" }, { status: 400 }) };
  const [plan] = await db.select({ employeeId: developmentPlans.employeeId, status: developmentPlans.status }).from(developmentPlans).where(eq(developmentPlans.id, planId));
  if (!plan) return { response: NextResponse.json({ error: "Plan not found" }, { status: 404 }) };
  const owner = await getEmployeeRef(plan.employeeId);
  const perms = owner ? planPermissions(session, owner, plan.status) : null;
  if (!perms || !perms.canView) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { planId, perms };
}

/** Whether the caller may change the structure of the OKR (objectives, key results, links): the same as editing the plan. */
export function structureDenied(perms: PlanPermissions): NextResponse | null {
  if (perms.needsReviewToEdit) return NextResponse.json({ error: PLAN_REVIEW_REQUIRED_MESSAGE, code: "plan_review_required" }, { status: 409 });
  if (!perms.canEditPlan) return NextResponse.json({ error: "Forbidden: only administrators and HR change the OKR of a plan." }, { status: 403 });
  return null;
}

/**
 * The objective and the caller's permissions on its plan, or the response to send: 400 for an invalid id, 404 when the objective
 * does not exist, 403 when the caller may not view the plan.
 */
export async function objectiveAccess(session: SessionData, objectiveId: number) {
  if (!Number.isInteger(objectiveId) || objectiveId < 1) return { response: NextResponse.json({ error: "Invalid id" }, { status: 400 }) };
  const [objective] = await db.select().from(planObjectives).where(eq(planObjectives.id, objectiveId));
  if (!objective) return { response: NextResponse.json({ error: "Objective not found" }, { status: 404 }) };
  const access = await planAccess(session, objective.planId);
  if ("response" in access) return access;
  return { objective, perms: access.perms };
}

/**
 * The key result, its plan id and the caller's permissions on that plan, or the response to send: 400 for an invalid id, 404 when
 * the key result does not exist, 403 when the caller may not view the plan.
 */
export async function keyResultAccess(session: SessionData, keyResultId: number) {
  if (!Number.isInteger(keyResultId) || keyResultId < 1) return { response: NextResponse.json({ error: "Invalid id" }, { status: 400 }) };
  const [row] = await db
    .select({ kr: planKeyResults, planId: planObjectives.planId })
    .from(planKeyResults)
    .innerJoin(planObjectives, eq(planObjectives.id, planKeyResults.objectiveId))
    .where(eq(planKeyResults.id, keyResultId));
  if (!row) return { response: NextResponse.json({ error: "Key result not found" }, { status: 404 }) };
  const access = await planAccess(session, row.planId);
  if ("response" in access) return access;
  return { keyResult: row.kr, planId: row.planId, perms: access.perms };
}

/** Checks the key result a goal is tied to: null (no link) or a key result of the same plan. Returns a message when it is not valid. */
export async function checkGoalKeyResult(value: unknown, planId: number): Promise<{ ok: true; keyResultId: number | null } | { ok: false; error: string }> {
  if (value === null) return { ok: true, keyResultId: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return { ok: false, error: "keyResultId must be a key result id or null" };
  const [row] = await db
    .select({ id: planKeyResults.id })
    .from(planKeyResults)
    .innerJoin(planObjectives, eq(planObjectives.id, planKeyResults.objectiveId))
    .where(and(eq(planKeyResults.id, value), eq(planObjectives.planId, planId)));
  return row ? { ok: true, keyResultId: value } : { ok: false, error: "That key result does not belong to this plan" };
}
