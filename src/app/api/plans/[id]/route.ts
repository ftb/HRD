import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  developmentPlans,
  employees,
  departments,
  planGoals,
  planReviews,
  employeeCompetencies,
  competencies,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);

    if (isNaN(planId)) {
      return NextResponse.json({ error: "Invalid plan ID" }, { status: 400 });
    }

    const [plan] = await db
      .select({
        id: developmentPlans.id,
        employeeId: developmentPlans.employeeId,
        title: developmentPlans.title,
        period: developmentPlans.period,
        targetRole: developmentPlans.targetRole,
        status: developmentPlans.status,
        priority: developmentPlans.priority,
        careerVision: developmentPlans.careerVision,
        strengths: developmentPlans.strengths,
        areasForGrowth: developmentPlans.areasForGrowth,
        budgetAllocated: developmentPlans.budgetAllocated,
        budgetSpent: developmentPlans.budgetSpent,
        mentorName: developmentPlans.mentorName,
        mentorTitle: developmentPlans.mentorTitle,
        completionPercentage: developmentPlans.completionPercentage,
        startDate: developmentPlans.startDate,
        targetCompletionDate: developmentPlans.targetCompletionDate,
        managerSignoff: developmentPlans.managerSignoff,
        employeeSignoff: developmentPlans.employeeSignoff,
        createdAt: developmentPlans.createdAt,
        updatedAt: developmentPlans.updatedAt,
        employeeName: employees.name,
        employeeEmail: employees.email,
        employeeTitle: employees.title,
        employeeLevel: employees.level,
        employeeAvatar: employees.avatarUrl,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
      })
      .from(developmentPlans)
      .innerJoin(employees, eq(developmentPlans.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(developmentPlans.id, planId));

    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // Fetch goals
    const goals = await db
      .select()
      .from(planGoals)
      .where(eq(planGoals.planId, planId))
      .orderBy(desc(planGoals.priority));

    // Fetch reviews
    const reviews = await db
      .select()
      .from(planReviews)
      .where(eq(planReviews.planId, planId))
      .orderBy(desc(planReviews.reviewDate));

    // Fetch employee competencies
    const userCompetencies = await db
      .select({
        id: employeeCompetencies.id,
        competencyId: competencies.id,
        name: competencies.name,
        category: competencies.category,
        description: competencies.description,
        currentScore: employeeCompetencies.currentScore,
        targetScore: employeeCompetencies.targetScore,
        notes: employeeCompetencies.notes,
      })
      .from(employeeCompetencies)
      .innerJoin(competencies, eq(employeeCompetencies.competencyId, competencies.id))
      .where(eq(employeeCompetencies.employeeId, plan.employeeId));

    const totalGoals = goals.length;
    const completedGoals = goals.filter((g) => g.status === "completed").length;
    const calcPercentage = totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0;
    const calcSpent = goals.reduce((acc, g) => acc + (g.cost || 0), 0);

    return NextResponse.json({
      ...plan,
      completionPercentage: calcPercentage,
      calculatedBudgetSpent: calcSpent,
      totalGoals,
      completedGoals,
      goals,
      reviews,
      competencies: userCompetencies,
    });
  } catch (error: unknown) {
    console.error("Error fetching plan detail:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);
    const body = await req.json();

    // Check permissions if modifying core plan structure
    const isCoreModification =
      body.title !== undefined ||
      body.targetRole !== undefined ||
      body.budgetAllocated !== undefined ||
      body.careerVision !== undefined ||
      body.strengths !== undefined ||
      body.areasForGrowth !== undefined;

    if (isCoreModification && !isAuthorizedAdminOrHr(req, body.userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can modify development plans." },
        { status: 403 }
      );
    }

    const allowedFields = [
      "title",
      "period",
      "targetRole",
      "status",
      "priority",
      "careerVision",
      "strengths",
      "areasForGrowth",
      "budgetAllocated",
      "budgetSpent",
      "mentorName",
      "mentorTitle",
      "completionPercentage",
      "startDate",
      "targetCompletionDate",
      "managerSignoff",
      "employeeSignoff",
    ];

    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    const [updated] = await db
      .update(developmentPlans)
      .set(updateData)
      .where(eq(developmentPlans.id, planId))
      .returning();

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Error updating plan:", error);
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
    const planId = parseInt(id, 10);
    const roleHeader = req.headers.get("x-user-role");

    if (!isAuthorizedAdminOrHr(req, roleHeader || undefined)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can delete development plans." },
        { status: 403 }
      );
    }

    await db.delete(developmentPlans).where(eq(developmentPlans.id, planId));

    return NextResponse.json({ success: true, message: "Plan deleted" });
  } catch (error: unknown) {
    console.error("Error deleting plan:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
