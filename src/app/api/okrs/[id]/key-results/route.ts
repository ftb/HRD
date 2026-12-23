import { NextRequest, NextResponse } from "next/server";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { planKeyResults } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { OKR_PROBLEM_MESSAGES, checkKeyResult } from "@/lib/okr";
import { objectiveAccess, structureDenied } from "@/lib/okr-access";

/**
 * POST /api/okrs/{id}/key-results — adds a key result to an objective.
 *
 * Access: signed-in; the objective's plan must be visible to the caller and its structure editable: HR, HR
 * Development and administrators while the plan is a draft or under review (`structureDenied`).
 * Path: `id` — the objective id.
 * Body: `{ title, unit?, startValue?, targetValue, currentValue? }`. Start defaults to 0 and current to the start;
 * the target must differ from the start. Limits: title 200, unit 32 characters.
 * Effects: audit `okr.key_result.create`.
 * Returns: 201 with the created key result.
 * Errors: 400 invalid id; 400 `title_required`, `title_too_long`, `unit_too_long`, `value_invalid`,
 * `start_equals_target`; 400 `too_many` (already 20 key results); 404 objective not found; 403 plan not
 * visible or not editable by the caller; 409 `plan_review_required` (a started plan must be put under review first);
 * 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const found = await objectiveAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    const denied = structureDenied(found.perms);
    if (denied) return denied;

    const checked = checkKeyResult(await req.json().catch(() => ({})));
    if ("problem" in checked) return NextResponse.json({ error: OKR_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    const [{ n }] = await db.select({ n: count() }).from(planKeyResults).where(eq(planKeyResults.objectiveId, found.objective.id));
    if (n >= 20) return NextResponse.json({ error: "At most 20 key results per objective", code: "too_many" }, { status: 400 });

    const created = await insertReturning(planKeyResults, { objectiveId: found.objective.id, ...checked.values });
    await recordAudit(auth.session, "okr.key_result.create", "key_result", created.id, { planId: found.objective.planId });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    logger.error("Error adding a key result", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
