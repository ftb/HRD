import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { planKeyResults } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { OKR_PROBLEM_MESSAGES, checkKeyResult, keyResultProgress } from "@/lib/okr";
import { keyResultAccess, structureDenied } from "@/lib/okr-access";

/**
 * Changes a key result. The current value is progress: whoever can update the progress of the plan (the person,
 * their manager, HR and administrators) can set it. Title, unit, start and target are the plan itself: plan editors only.
 *
 * PATCH /api/key-results/{id}
 *
 * Access: signed-in; the plan must be visible to the caller (the owner, their manager, HR, HR Development,
 * administrators). Sending `currentValue` needs `canUpdateProgress` (visible plan that is not under review or
 * completed, except for HR / administrators, who can always). Sending any of `title`, `unit`, `startValue`,
 * `targetValue` needs the structure to be editable (HR, HR Development, administrators; plan draft or under review).
 * Path: `id` — the key result id.
 * Body: any of `{ title, unit, startValue, targetValue, currentValue }`; what is not sent stays as it is.
 * Effects: audit `okr.key_result.update` (with the new current value and the progress).
 * Returns: 200 with the updated key result.
 * Errors: 400 invalid id; 400 `value_invalid` when the body changes nothing, plus `title_required`,
 * `title_too_long`, `unit_too_long`, `value_invalid`, `start_equals_target`; 404 key result not found; 403 plan not
 * visible, structure not editable, or progress not updatable now; 409 `plan_review_required`; 401, 403
 * `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const found = await keyResultAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;

    const body = await req.json().catch(() => ({}));
    const structural = ["title", "unit", "startValue", "targetValue"].some((k) => body[k] !== undefined);
    if (structural) {
      const denied = structureDenied(found.perms);
      if (denied) return denied;
    }
    if (body.currentValue !== undefined && !found.perms.canUpdateProgress) {
      return NextResponse.json({ error: "Forbidden: this plan cannot be updated now." }, { status: 403 });
    }
    if (!structural && body.currentValue === undefined) return NextResponse.json({ error: "Nothing to change", code: "value_invalid" }, { status: 400 });

    const checked = checkKeyResult(body, found.keyResult);
    if ("problem" in checked) return NextResponse.json({ error: OKR_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    const updated = await updateReturning(planKeyResults, found.keyResult.id, { ...checked.values, updatedAt: new Date() });
    await recordAudit(auth.session, "okr.key_result.update", "key_result", found.keyResult.id, {
      planId: found.planId,
      currentValue: checked.values.currentValue,
      progress: keyResultProgress(checked.values.startValue, checked.values.targetValue, checked.values.currentValue),
    });
    return NextResponse.json(updated);
  } catch (error) {
    logger.error("Error updating a key result", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/key-results/{id} — deletes a key result (goals that pointed at it stay, unlinked).
 *
 * Access: the plan must be visible and its structure editable (HR, HR Development, administrators; draft or under review).
 * Path: `id` — the key result id.
 * Effects: audit `okr.key_result.delete`.
 * Returns: 200 `{ success: true }`.
 * Errors: 400 invalid id; 404 key result not found; 403 not visible / not editable; 409 `plan_review_required`;
 * 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const found = await keyResultAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    const denied = structureDenied(found.perms);
    if (denied) return denied;
    await db.delete(planKeyResults).where(eq(planKeyResults.id, found.keyResult.id));
    await recordAudit(auth.session, "okr.key_result.delete", "key_result", found.keyResult.id, { planId: found.planId });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting a key result", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
