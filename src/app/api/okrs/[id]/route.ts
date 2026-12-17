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

/** Changes the title or description of an objective. Plan editors only. */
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

/** Deletes an objective with its key results (the goals that pointed at them stay, unlinked). Plan editors only. */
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
