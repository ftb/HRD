import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning, updateReturning } from "@/db/helpers";
import { competencies, employeeCompetencies } from "@/db/schema";
import { isInUse, NOT_IN_USE_CODE } from "@/lib/catalog-validity";
import { eq, and } from "drizzle-orm";
import { requireSession } from "@/lib/auth-check";
import { getEmployeeRef, canManageEmployee } from "@/lib/employee-fields";

/**
 * POST /api/employees/{id}/competencies — records (or updates) the assessment of one competency for a person.
 *
 * Access: the person's manager (by managerId), administrators, HR and HR Development (canManageEmployee). The
 * person cannot assess themselves: they get 403.
 * Path / Body: `id` — the employee id; `competencyId` and `currentScore` (required), `targetScore` (default 4 for
 * a new assessment, otherwise unchanged), `notes`.
 * Effects: creates the assessment, or updates the existing one for that person and competency; sets the
 * assessment date to today; audit `assessment.create` / `assessment.update`.
 * Returns: 201 with the new assessment, or 200 with the updated one.
 * Errors: 400 invalid id or missing competencyId/currentScore; 401 not signed in; 403 not allowed; 404 no such
 * employee or competency; 409 `catalog_item_not_in_use` when the competency is inactive or outside its validity
 * dates; 500 unexpected failure.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    if (Number.isNaN(employeeId)) {
      return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    }

    // Assessments may be written by the employee's manager, administrators and HR only (no self-assessment).
    const target = await getEmployeeRef(employeeId);
    if (!target) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }
    if (!canManageEmployee(session, target)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();

    const { competencyId, currentScore, targetScore, notes } = body;

    if (!competencyId || currentScore === undefined) {
      return NextResponse.json(
        { error: "Competency ID and current score are required" },
        { status: 400 }
      );
    }

    const [comp] = await db.select().from(competencies).where(eq(competencies.id, parseInt(competencyId, 10))).limit(1);
    if (!comp) {
      return NextResponse.json({ error: "Competency not found" }, { status: 404 });
    }
    if (!isInUse(comp)) {
      return NextResponse.json(
        { error: "This competency is not in use: it is inactive or outside its validity dates.", code: NOT_IN_USE_CODE },
        { status: 409 }
      );
    }

    const [existing] = await db
      .select()
      .from(employeeCompetencies)
      .where(
        and(
          eq(employeeCompetencies.employeeId, employeeId),
          eq(employeeCompetencies.competencyId, parseInt(competencyId, 10))
        )
      );

    const today = new Date().toISOString().split("T")[0];

    if (existing) {
      const updated = await updateReturning(employeeCompetencies, existing.id, {
          currentScore: Number(currentScore),
          targetScore: targetScore !== undefined ? Number(targetScore) : existing.targetScore,
          notes: notes !== undefined ? notes : existing.notes,
          lastAssessedDate: today,
          updatedAt: new Date(),
        });

      await recordAudit(session, "assessment.update", "employee", employeeId, { competencyId: Number(competencyId), currentScore: Number(currentScore) });
      return NextResponse.json(updated);
    } else {
      const inserted = await insertReturning(employeeCompetencies, {
          employeeId,
          competencyId: parseInt(competencyId, 10),
          currentScore: Number(currentScore),
          targetScore: targetScore !== undefined ? Number(targetScore) : 4,
          notes: notes || "",
          lastAssessedDate: today,
        });

      await recordAudit(session, "assessment.create", "employee", employeeId, { competencyId: Number(competencyId), currentScore: Number(currentScore) });
      return NextResponse.json(inserted, { status: 201 });
    }
  } catch (error: unknown) {
    logger.error("Error saving competency", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
