import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { talentAssessments } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { canManageEmployee, getEmployeeRef } from "@/lib/employee-fields";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { loadTalentPeople } from "@/lib/talent";
import { parseRatings } from "@/lib/talent-rules";

/**
 * The talent ratings of one person (9-box and flight risk): HR, administrators and the person's manager.
 * The person themselves never sees them (403, like everybody else), so ids cannot be probed.
 *  - GET: the person with the ratings (null while not rated).
 *  - PUT: sets the ratings; each value 1-3 or empty, at least one thing set.
 *  - DELETE: removes them.
 */
type Ctx = { params: Promise<{ id: string }> };

async function authorize(req: NextRequest, context: Ctx) {
  const auth = await requireSession(req);
  if ("response" in auth) return { response: auth.response };
  const { id } = await context.params;
  const employeeId = Number(id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { response: NextResponse.json({ error: "Invalid employee id" }, { status: 400 }) };
  }
  const ref = await getEmployeeRef(employeeId);
  if (!ref) return { response: NextResponse.json({ error: "Employee not found" }, { status: 404 }) };
  if (!canManageEmployee(auth.session, ref)) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { session: auth.session, employeeId };
}

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const [person] = await loadTalentPeople({ kind: "ids", ids: [a.employeeId] });
    return NextResponse.json({ person: person ?? null });
  } catch (error) {
    logger.error("Error reading talent ratings", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const body = await req.json().catch(() => null);
    const parsed = parseRatings(body);
    if ("error" in parsed) return NextResponse.json({ error: `Invalid ratings: ${parsed.error}`, code: parsed.error }, { status: 400 });
    const v = parsed.value;
    const now = new Date();
    await db
      .insert(talentAssessments)
      .values({ employeeId: a.employeeId, ...v, updatedBy: a.session.uid, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { ...v, updatedBy: a.session.uid, updatedAt: now } });
    await recordAudit(a.session, "talent.rate", "employee", a.employeeId, {
      performance: v.performance,
      potential: v.potential,
      flightRisk: v.flightRisk,
      lossImpact: v.lossImpact,
    });
    const [person] = await loadTalentPeople({ kind: "ids", ids: [a.employeeId] });
    return NextResponse.json({ person: person ?? null });
  } catch (error) {
    logger.error("Error saving talent ratings", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const [row] = await db.select({ id: talentAssessments.id }).from(talentAssessments).where(eq(talentAssessments.employeeId, a.employeeId));
    if (!row) return NextResponse.json({ error: "No ratings for this person" }, { status: 404 });
    await db.delete(talentAssessments).where(eq(talentAssessments.employeeId, a.employeeId));
    await recordAudit(a.session, "talent.clear", "employee", a.employeeId);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error removing talent ratings", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
