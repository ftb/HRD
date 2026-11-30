import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { developmentPlans, employees, departments, planGoals } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get("departmentId");
    const status = searchParams.get("status");
    const employeeId = searchParams.get("employeeId");
    const search = searchParams.get("search");

    const conditions = [];

    if (departmentId && departmentId !== "all") {
      conditions.push(eq(employees.departmentId, parseInt(departmentId, 10)));
    }

    if (status && status !== "all") {
      conditions.push(eq(developmentPlans.status, status));
    }

    if (employeeId) {
      conditions.push(eq(developmentPlans.employeeId, parseInt(employeeId, 10)));
    }

    const query = db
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
      .orderBy(desc(developmentPlans.updatedAt));

    let results = await (conditions.length > 0 ? query.where(and(...conditions)) : query);

    if (search) {
      const s = search.toLowerCase();
      results = results.filter(
        (p) =>
          p.title.toLowerCase().includes(s) ||
          p.employeeName.toLowerCase().includes(s) ||
          p.targetRole.toLowerCase().includes(s) ||
          (p.departmentName && p.departmentName.toLowerCase().includes(s))
      );
    }

    const allGoals = await db.select().from(planGoals);
    const plansWithCounts = results.map((plan) => {
      const goals = allGoals.filter((g) => g.planId === plan.id);
      const totalGoals = goals.length;
      const completedGoals = goals.filter((g) => g.status === "completed").length;
      const calcPercentage = totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : plan.completionPercentage;

      return {
        ...plan,
        totalGoals,
        completedGoals,
        completionPercentage: calcPercentage,
      };
    });

    return NextResponse.json(plansWithCounts);
  } catch (error: unknown) {
    console.error("Error fetching plans:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      employeeId,
      title,
      period,
      targetRole,
      priority = "medium",
      careerVision = "",
      strengths = "",
      areasForGrowth = "",
      budgetAllocated = 2000,
      mentorName = "",
      mentorTitle = "",
      startDate = new Date().toISOString().split("T")[0],
      targetCompletionDate = "",
      goals = [],
      userRole,
    } = body;

    // RBAC: Only admin and hr can insert development plans
    if (!isAuthorizedAdminOrHr(req, userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can create development plans." },
        { status: 403 }
      );
    }

    if (!employeeId || !title || !targetRole) {
      return NextResponse.json(
        { error: "Employee, Title, and Target Role are required" },
        { status: 400 }
      );
    }

    const [newPlan] = await db
      .insert(developmentPlans)
      .values({
        employeeId: parseInt(employeeId, 10),
        title,
        period: period || "Annual 2026",
        targetRole,
        priority,
        careerVision,
        strengths,
        areasForGrowth,
        budgetAllocated: Number(budgetAllocated) || 0,
        budgetSpent: 0,
        mentorName,
        mentorTitle,
        completionPercentage: 0,
        status: "in_progress",
        startDate,
        targetCompletionDate: targetCompletionDate || null,
        managerSignoff: false,
        employeeSignoff: false,
      })
      .returning();

    if (goals && Array.isArray(goals) && goals.length > 0) {
      const goalsToInsert = goals.map((g: any) => ({
        planId: newPlan.id,
        title: g.title,
        frameworkCategory: g.frameworkCategory || "experiential_70",
        description: g.description || "",
        targetDate: g.targetDate || null,
        status: g.status || "not_started",
        priority: g.priority || "medium",
        successCriteria: g.successCriteria || "",
        estimatedHours: Number(g.estimatedHours) || 10,
        cost: Number(g.cost) || 0,
      }));

      await db.insert(planGoals).values(goalsToInsert);
    }

    return NextResponse.json(newPlan, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating plan:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
