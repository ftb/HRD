import { NextRequest, NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { planKeyResults, planObjectives } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { OKR_PROBLEM_MESSAGES, checkKeyResult, checkObjective, keyResultProgress, objectiveProgress } from "@/lib/okr";
import { planAccess, structureDenied } from "@/lib/okr-access";

/**
 * GET /api/plans/{id}/okrs — the objectives of a plan with their key results and progress. Anyone who can see the plan can read them.
 *
 * Access: signed-in, and the plan must be visible to the caller (the owner, their manager, HR, HR Development, administrators).
 * Path: `id` — the plan id.
 * Returns: 200 `{ objectives: [{ ...objective, keyResults: [{ ...keyResult, progress }], progress }], progress,
 * canEdit, canUpdateValues }`. Progress values are percentages; the plan's is the rounded mean of its objectives
 * (0 when there are none).
 * Errors: 400 invalid plan id; 404 plan not found; 403 plan not visible; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const access = await planAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in access) return access.response;

    const objectives = await db.select().from(planObjectives).where(eq(planObjectives.planId, access.planId)).orderBy(asc(planObjectives.id));
    const keyResults = objectives.length
      ? await db.select().from(planKeyResults).where(inArray(planKeyResults.objectiveId, objectives.map((o) => o.id))).orderBy(asc(planKeyResults.id))
      : [];
    const items = objectives.map((o) => {
      const krs = keyResults.filter((k) => k.objectiveId === o.id).map((k) => ({ ...k, progress: keyResultProgress(k.startValue, k.targetValue, k.currentValue) }));
      return { ...o, keyResults: krs, progress: objectiveProgress(krs) };
    });
    const progress = items.length ? Math.round(items.reduce((n, o) => n + o.progress, 0) / items.length) : 0;
    return NextResponse.json({ objectives: items, progress, canEdit: access.perms.canEditPlan, canUpdateValues: access.perms.canUpdateProgress });
  } catch (error) {
    logger.error("Error reading the OKR of a plan", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/plans/{id}/okrs — adds an objective to a plan, optionally with its first key results.
 *
 * Access: signed-in; the plan must be visible and its structure editable: HR, HR Development and administrators while
 * the plan is a draft or under review (`structureDenied`).
 * Path: `id` — the plan id.
 * Body: `{ title (max 200), description? (max 2000), keyResults?: [{ title, unit?, startValue?, targetValue, currentValue? }] }`
 * (at most 20 key results).
 * Effects: audit `okr.create` (with the number of key results).
 * Returns: 201 with the created objective.
 * Errors: 400 invalid plan id; 400 `title_required`, `title_too_long`, `description_too_long`, `unit_too_long`,
 * `value_invalid`, `start_equals_target`; 400 `too_many`; 404 plan not found; 403 plan not visible or not editable;
 * 409 `plan_review_required`; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const access = await planAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in access) return access.response;
    const denied = structureDenied(access.perms);
    if (denied) return denied;

    const body = await req.json().catch(() => ({}));
    const objective = checkObjective(body);
    if ("problem" in objective) return NextResponse.json({ error: OKR_PROBLEM_MESSAGES[objective.problem], code: objective.problem }, { status: 400 });
    const rawKrs: unknown[] = Array.isArray(body.keyResults) ? body.keyResults : [];
    if (rawKrs.length > 20) return NextResponse.json({ error: "At most 20 key results at a time", code: "too_many" }, { status: 400 });
    const krs = [];
    for (const raw of rawKrs) {
      const checked = checkKeyResult((raw ?? {}) as Record<string, unknown>);
      if ("problem" in checked) return NextResponse.json({ error: OKR_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
      krs.push(checked.values);
    }

    const created = await insertReturning(planObjectives, { planId: access.planId, title: objective.title!, description: objective.description ?? null });
    for (const k of krs) await db.insert(planKeyResults).values({ objectiveId: created.id, ...k });
    await recordAudit(auth.session, "okr.create", "objective", created.id, { planId: access.planId, keyResults: krs.length });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    logger.error("Error adding an objective", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
