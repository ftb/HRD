import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { planGoals, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);
    const body = await req.json();

    const {
      title,
      frameworkCategory = "experiential_70",
      description = "",
      targetDate = "",
      status = "not_started",
      priority = "medium",
      successCriteria = "",
      evidenceNotes = "",
      estimatedHours = 10,
      cost = 0,
      userRole,
    } = body;

    // RBAC: only admin and hr can insert development plan goals
    if (!isAuthorizedAdminOrHr(req, userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can add development plan milestones." },
        { status: 403 }
      );
    }

    if (!title) {
      return NextResponse.json({ error: "Goal title is required" }, { status: 400 });
    }

    const [newGoal] = await db
      .insert(planGoals)
      .values({
        planId,
        title,
        frameworkCategory,
        description,
        targetDate: targetDate || null,
        status,
        priority,
        successCriteria,
        evidenceNotes,
        estimatedHours: Number(estimatedHours) || 0,
        cost: Number(cost) || 0,
      })
      .returning();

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

    return NextResponse.json(newGoal, { status: 201 });
  } catch (error: unknown) {
    console.error("Error adding goal:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
