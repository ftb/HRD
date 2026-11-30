import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employeeCompetencies } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { requireSession } from "@/lib/auth-check";
import { getCallerName, getEmployeeRef, canSeeSensitive } from "@/lib/employee-fields";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    if (Number.isNaN(employeeId)) {
      return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    }

    // Assessments may be written by the employee, their manager, administrators and HR only.
    const target = await getEmployeeRef(employeeId);
    if (!target) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }
    const callerName = await getCallerName(session);
    if (!canSeeSensitive(session, callerName, target)) {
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
      const [updated] = await db
        .update(employeeCompetencies)
        .set({
          currentScore: Number(currentScore),
          targetScore: targetScore !== undefined ? Number(targetScore) : existing.targetScore,
          notes: notes !== undefined ? notes : existing.notes,
          lastAssessedDate: today,
          updatedAt: new Date(),
        })
        .where(eq(employeeCompetencies.id, existing.id))
        .returning();

      return NextResponse.json(updated);
    } else {
      const [inserted] = await db
        .insert(employeeCompetencies)
        .values({
          employeeId,
          competencyId: parseInt(competencyId, 10),
          currentScore: Number(currentScore),
          targetScore: targetScore !== undefined ? Number(targetScore) : 4,
          notes: notes || "",
          lastAssessedDate: today,
        })
        .returning();

      return NextResponse.json(inserted, { status: 201 });
    }
  } catch (error: unknown) {
    console.error("Error saving competency:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
