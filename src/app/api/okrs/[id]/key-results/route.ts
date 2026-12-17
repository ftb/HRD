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

/** Adds a key result to an objective: { title, unit?, startValue?, targetValue, currentValue? }. Plan editors only. */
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
