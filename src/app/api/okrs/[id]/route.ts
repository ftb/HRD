import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { planObjectives } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { OKR_PROBLEM_MESSAGES, checkObjective } from "@/lib/okr";
import { objectiveAccess, structureDenied } from "@/lib/okr-access";

/**
 * PATCH /api/okrs/{id} — changes the title and/or the description of an objective.
 *
 * Access: as POST /api/okrs/{id}/key-results — the plan must be visible and its structure editable (HR, HR
 * Development, administrators; draft or under review).
 * Path: `id` — the objective id.
 * Body: `{ title?, description? }`. A title, when sent, cannot be empty (max 200); an empty description clears it (max 2000).
 * Effects: audit `okr.update`.
 * Returns: 200 with the updated objective.
 * Errors: 400 invalid id; 400 `title_required`, `title_too_long`, `description_too_long`; 404 objective not
 * found; 403 not visible / not editable; 409 `plan_review_required`; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const found = await objectiveAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    const denied = structureDenied(found.perms);
    if (denied) return denied;

    const body = await req.json().catch(() => ({}));
    const checked = checkObjective(body, true);
    if ("problem" in checked) return NextResponse.json({ error: OKR_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    const updated = await updateReturning(planObjectives, found.objective.id, { ...checked, updatedAt: new Date() });
    await recordAudit(auth.session, "okr.update", "objective", found.objective.id, { planId: found.objective.planId });
    return NextResponse.json(updated);
  } catch (error) {
    logger.error("Error updating an objective", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/okrs/{id} — deletes an objective with its key results (the goals that pointed at them stay, unlinked).
 *
 * Access: as PATCH — the plan must be visible and its structure editable.
 * Path: `id` — the objective id.
 * Effects: audit `okr.delete`.
 * Returns: 200 `{ success: true }`.
 * Errors: 400 invalid id; 404 objective not found; 403 not visible / not editable; 409 `plan_review_required`;
 * 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const found = await objectiveAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    const denied = structureDenied(found.perms);
    if (denied) return denied;
    await db.delete(planObjectives).where(eq(planObjectives.id, found.objective.id));
    await recordAudit(auth.session, "okr.delete", "objective", found.objective.id, { planId: found.objective.planId });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting an objective", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
