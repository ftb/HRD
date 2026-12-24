import { logger } from "@/lib/logger";
import { notifyPlanEvent } from "@/lib/notifications";
import { PLAN_DATES_MESSAGES, planDatesProblem } from "@/lib/plan-dates";
import { GOAL_PROBLEM_MESSAGES, checkBlueprintGoals } from "@/lib/self-learning";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { developmentPlans, employees, departments, planGoals } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { isAuthorizedAdminOrHr, requireSession } from "@/lib/auth-check";
import { planPermissions } from "@/lib/plan-permissions";

/**
 * GET /api/plans — the development plans the caller may see, most recently updated first.
 *
 * Access: any signed-in user, but only the plans they may view: their own, those of their direct reports, and all of them
 * for administrators, HR and HR Development (see planPermissions).
 * Query: `departmentId` (a number, or "all"), `status` ("all" or one plan status), `employeeId`, and `search` (case-insensitive, in
 * the plan title, employee name, target role or department name).
 * Returns: 200, the plans with the employee and department data, `totalGoals`, `completedGoals`, `completionPercentage`
 * (worked out from the goals when there are any) and `permissions` (what the caller may do with each plan).
 * Errors: 400 when `departmentId` or `employeeId` is not a number; 401; 403 `PASSWORD_CHANGE_REQUIRED`; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get("departmentId");
    const status = searchParams.get("status");
    const employeeId = searchParams.get("employeeId");
    const search = searchParams.get("search");

    const conditions = [];

    if (departmentId && departmentId !== "all") {
      const parsed = parseInt(departmentId, 10);
      if (Number.isNaN(parsed)) {
        return NextResponse.json({ error: "Invalid departmentId" }, { status: 400 });
      }
      conditions.push(eq(employees.departmentId, parsed));
    }

    if (status && status !== "all") {
      conditions.push(eq(developmentPlans.status, status));
    }

    if (employeeId) {
      const parsed = parseInt(employeeId, 10);
      if (Number.isNaN(parsed)) {
        return NextResponse.json({ error: "Invalid employeeId" }, { status: 400 });
      }
      conditions.push(eq(developmentPlans.employeeId, parsed));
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
        managerSignedAt: developmentPlans.managerSignedAt,
        employeeSignedAt: developmentPlans.employeeSignedAt,
        createdAt: developmentPlans.createdAt,
        updatedAt: developmentPlans.updatedAt,
        employeeName: employees.name,
        employeeEmail: employees.email,
        employeeTitle: employees.title,
        employeeLevel: employees.level,
        employeeAvatar: employees.avatarUrl,
        employeeManagerId: employees.managerId,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
      })
      .from(developmentPlans)
      .innerJoin(employees, eq(developmentPlans.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .orderBy(desc(developmentPlans.updatedAt));

    const rows = await (conditions.length > 0 ? query.where(and(...conditions)) : query);

    // Plans are visible to their employee, the employee's manager, administrators and HR only.
    const visible = rows.flatMap((r) => {
      const permissions = planPermissions(
        session,
        { id: r.employeeId, managerId: r.employeeManagerId },
        r.status
      );
      if (!permissions.canView) return [];
      const { employeeManagerId: _mid, ...plan } = r;
      return [{ ...plan, permissions }];
    });
    let results = visible;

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
    logger.error("Error fetching plans", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/plans — creates a development plan, always as a draft.
 *
 * Access: administrators, HR and HR Development (isAuthorizedAdminOrHr, which accepts every privileged role); anybody else gets 403.
 * Body: `{ employeeId, title, targetRole, targetCompletionDate (YYYY-MM-DD, required) }` and, with their defaults, `period` ("Annual 2026"),
 * `priority` ("medium"), `careerVision`, `strengths`, `areasForGrowth`, `budgetAllocated` (2000), `mentorName`, `mentorTitle`, `startDate`
 * (today, and not after the end date) and `goals` (starter goals from a plan model; each is checked before anything is created).
 * Effects: the plan has no signatures and 0% completion and starts by itself when the employee and the manager have both signed;
 * audit `plan.create`; notification of the creation.
 * Returns: 201 with the plan.
 * Errors: 403; 400 when employee, title or target role is missing, with `code` `end_required`, `end_invalid`, `start_invalid`
 * or `end_before_start` for the dates, or a goal problem `code` with `goalIndex`; 500.
 */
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
    } = body;

    // RBAC: Only admin and hr can insert development plans
    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can create development plans." },
        { status: 403 }
      );
    }

    if (!employeeId || !title || !targetRole) {
      return NextResponse.json(
        { error: "Employee, Title, and Target Role are required" },
        { status: 400 }
      );
    }

    // Every plan has a planned end date (and, when given, a start date before it).
    const datesProblem = planDatesProblem(startDate, targetCompletionDate);
    if (datesProblem) {
      return NextResponse.json({ error: PLAN_DATES_MESSAGES[datesProblem], code: datesProblem }, { status: 400 });
    }

    // Starter goals (from a plan model): category and self-learning resource are checked before anything is created.
    const checkedGoals = checkBlueprintGoals(goals);
    if ("problem" in checkedGoals) {
      return NextResponse.json(
        { error: GOAL_PROBLEM_MESSAGES[checkedGoals.problem], code: checkedGoals.problem, goalIndex: checkedGoals.index },
        { status: 400 }
      );
    }

    const newPlan = await insertReturning(developmentPlans, {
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
        // A new plan is a draft: it starts (in_progress) once the employee and the manager have both signed.
        status: "draft",
        startDate,
        targetCompletionDate,
        managerSignoff: false,
        employeeSignoff: false,
      });

    if (checkedGoals.goals.length > 0) {
      const goalsToInsert = checkedGoals.goals.map((g: any) => ({
        planId: newPlan.id,
        title: g.title,
        frameworkCategory: g.frameworkCategory,
        resourceType: g.resourceType ?? null,
        resourceCreator: g.resourceCreator ?? null,
        resourceUrl: g.resourceUrl ?? null,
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

    await auditFromRequest(req, "plan.create", "plan", newPlan.id, { employeeId: newPlan.employeeId, title: newPlan.title });
    notifyPlanEvent(newPlan.id, { type: "created" });
    return NextResponse.json(newPlan, { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating plan", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
