import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { planGoals, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth-check";
import { getCallerName, getEmployeeRef, canSeeSensitive, canManageEmployee } from "@/lib/employee-fields";
import { SessionData } from "@/lib/session";

type Allowed = "view" | "manage";

/** Resolves the goal and checks the caller may act on its plan's employee; returns a response on failure. */
async function authorizeGoal(
  session: SessionData,
  goalId: number,
  mode: Allowed
): Promise<{ existing: typeof planGoals.$inferSelect } | { response: NextResponse }> {
  if (Number.isNaN(goalId)) {
    return { response: NextResponse.json({ error: "Invalid goal id" }, { status: 400 }) };
  }
  const [existing] = await db.select().from(planGoals).where(eq(planGoals.id, goalId));
  if (!existing) {
    return { response: NextResponse.json({ error: "Goal not found" }, { status: 404 }) };
  }
  const [plan] = await db
    .select({ employeeId: developmentPlans.employeeId })
    .from(developmentPlans)
    .where(eq(developmentPlans.id, existing.planId));
  const owner = plan ? await getEmployeeRef(plan.employeeId) : null;
  const callerName = await getCallerName(session);
  const allowed = owner && (mode === "view" ? canSeeSensitive(session, callerName, owner) : canManageEmployee(session, callerName, owner));
  if (!allowed) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { existing };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const goalId = parseInt(id, 10);

    // The employee, their manager, administrators and HR may update progress on a goal.
    const checked = await authorizeGoal(auth.session, goalId, "view");
    if ("response" in checked) return checked.response;
    const { existing } = checked;

    const body = await req.json();

    const allowed = [
      "title",
      "frameworkCategory",
      "description",
      "targetDate",
      "status",
      "priority",
      "successCriteria",
      "evidenceNotes",
      "estimatedHours",
      "cost",
    ];

    const updateData: Record<string, any> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    await db
      .update(planGoals)
      .set(updateData)
      .where(eq(planGoals.id, goalId));

    const [updated] = await db
      .select()
      .from(planGoals)
      .where(eq(planGoals.id, goalId));

    // Recalculate plan completion percentage & budget
    const planId = existing.planId;
    const allGoals = await db.select().from(planGoals).where(eq(planGoals.planId, planId));
    const completed = allGoals.filter((g) => g.status === "completed").length;
    const completionPct = allGoals.length > 0 ? Math.round((completed / allGoals.length) * 100) : 0;
    const totalSpent = allGoals.reduce((sum, g) => sum + (g.cost || 0), 0);

    // If all completed, can auto-suggest status
    await db
      .update(developmentPlans)
      .set({
        completionPercentage: completionPct,
        budgetSpent: totalSpent,
        updatedAt: new Date(),
      })
      .where(eq(developmentPlans.id, planId));

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Error updating goal:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const goalId = parseInt(id, 10);

    // Deleting a goal: the employee's manager, administrators and HR only.
    const checked = await authorizeGoal(auth.session, goalId, "manage");
    if ("response" in checked) return checked.response;
    const { existing } = checked;

    const planId = existing.planId;
    await db.delete(planGoals).where(eq(planGoals.id, goalId));

    // Recalculate plan completion percentage
    const allGoals = await db.select().from(planGoals).where(eq(planGoals.planId, planId));
    const completed = allGoals.filter((g) => g.status === "completed").length;
    const completionPct = allGoals.length > 0 ? Math.round((completed / allGoals.length) * 100) : 0;
    const totalSpent = allGoals.reduce((sum, g) => sum + (g.cost || 0), 0);

    await db
      .update(developmentPlans)
      .set({
        completionPercentage: completionPct,
        budgetSpent: totalSpent,
        updatedAt: new Date(),
      })
      .where(eq(developmentPlans.id, planId));

    return NextResponse.json({ success: true, message: "Goal deleted" });
  } catch (error: unknown) {
    console.error("Error deleting goal:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
