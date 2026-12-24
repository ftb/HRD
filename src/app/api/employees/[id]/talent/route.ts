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
// Route context: the dynamic segment is the employee id.
type Ctx = { params: Promise<{ id: string }> };

// Checks the caller may manage this person (canManageEmployee) and returns the session and employee id, or the error response.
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

/**
 * GET /api/employees/{id}/talent — the person with their talent ratings.
 *
 * Access: administrators, HR, HR Development and the person's manager (canManageEmployee); the person themselves
 * gets 403.
 * Path: `id` — the employee id.
 * Returns: 200, `{ person }` (loadTalentPeople), or `{ person: null }` when there is nothing to show.
 * Errors: 400 invalid id; 401 not signed in; 403 not allowed; 404 no such employee; 500 unexpected failure.
 */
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

/**
 * PUT /api/employees/{id}/talent — sets (replaces) the person's talent ratings.
 *
 * Access: same as GET (administrators, HR, HR Development, the person's manager).
 * Path / Body: `id` — the employee id; `performance`, `potential`, `flightRisk`, `lossImpact` — each 1-3 or
 * empty, and `notes` (text, at most 2000 characters); at least one value or the notes must be set.
 * Effects: creates or updates the ratings, remembering who saved them and when; audit `talent.rate`.
 * Returns: 200, `{ person }`.
 * Errors: 400 `Invalid ratings` with `code` `invalid_level`, `invalid_notes` or `empty`, or invalid id; 403 not
 * allowed; 404 no such employee; 500 unexpected failure.
 */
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

/**
 * DELETE /api/employees/{id}/talent — removes the person's talent ratings.
 *
 * Access: same as GET.
 * Path: `id` — the employee id.
 * Effects: deletes the ratings; audit `talent.clear`.
 * Returns: 200, `{ success: true }`.
 * Errors: 400 invalid id; 403 not allowed; 404 no such employee, or no ratings for this person; 500 unexpected failure.
 */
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
