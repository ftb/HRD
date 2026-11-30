import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { planGoals, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = parseInt(id, 10);
    const body = await req.json();

    const [existing] = await db.select().from(planGoals).where(eq(planGoals.id, goalId));
    if (!existing) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404 });
    }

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
    const { id } = await context.params;
    const goalId = parseInt(id, 10);

    const [existing] = await db.select().from(planGoals).where(eq(planGoals.id, goalId));
    if (!existing) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404 });
    }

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
