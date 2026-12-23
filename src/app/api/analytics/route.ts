import { logger } from "@/lib/logger";
import { RESOURCE_TYPES, type ResourceType } from "@/lib/self-learning";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  developmentPlans,
  employees,
  departments,
  planGoals,
  planReviews,
  competencies,
  employeeCompetencies,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { daysLate, todayIso } from "@/lib/plan-lateness";
import { isPrivilegedRole, requireSession, requirePrivileged } from "@/lib/auth-check";

/**
 * GET /api/analytics — the figures of the Analytics page, over the whole organization.
 *
 * Access: administrators, HR and HR Development (requirePrivileged).
 * Returns: 200 `{ totalEmployees, totalPlans, activePlans (in progress or under review), completedPlans, totalBudgetAllocated,
 * totalBudgetSpent, avgCompletion (rounded %), frameworkStats (goals total / completed for the 70-20-10 shares
 * experiential, social and formal, plus selfLearning with its `byType` counts), statusCounts (draft, in_progress,
 * under_review, completed), draftPlans, overduePlans, overduePlanList (the 8 plans most days past their end date),
 * departmentBreakdown (headcount, plans, budget and average completion per department), skillGaps (the 5 competencies
 * with the widest positive gap between average target and current score), recentReviews (the last 6 plan reviews,
 * which name individual people: empty for HR Development) }`.
 * Errors: 401 / 403 when not allowed; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    // Only ids and departments are needed here; never load password hashes or contact data.
    const allEmployees = await db
      .select({ id: employees.id, name: employees.name, departmentId: employees.departmentId })
      .from(employees);
    const allPlans = await db.select().from(developmentPlans);
    const allGoals = await db.select().from(planGoals);
    // Review text names individual employees: administrators and HR only.
    const allReviews = !isPrivilegedRole(auth.session.role) ? [] : await db
      .select({
        id: planReviews.id,
        planId: planReviews.planId,
        reviewerName: planReviews.reviewerName,
        reviewerRole: planReviews.reviewerRole,
        reviewDate: planReviews.reviewDate,
        overallRating: planReviews.overallRating,
        feedback: planReviews.feedback,
        keyAchievements: planReviews.keyAchievements,
        nextMilestones: planReviews.nextMilestones,
        planTitle: developmentPlans.title,
        employeeName: employees.name,
      })
      .from(planReviews)
      .innerJoin(developmentPlans, eq(planReviews.planId, developmentPlans.id))
      .innerJoin(employees, eq(developmentPlans.employeeId, employees.id))
      .orderBy(desc(planReviews.reviewDate))
      .limit(6);

    const allDepts = await db.select().from(departments);
    const allComps = await db.select().from(competencies);
    const allAssessments = await db.select().from(employeeCompetencies);

    // High level metrics
    const totalEmployees = allEmployees.length;
    const totalPlans = allPlans.length;
    const activePlans = allPlans.filter((p) => p.status === "in_progress" || p.status === "under_review").length;
    const completedPlans = allPlans.filter((p) => p.status === "completed").length;

    const totalBudgetAllocated = allPlans.reduce((sum, p) => sum + (p.budgetAllocated || 0), 0);
    const totalBudgetSpent = allPlans.reduce((sum, p) => sum + (p.budgetSpent || 0), 0);

    const avgCompletion =
      allPlans.length > 0
        ? Math.round(allPlans.reduce((sum, p) => sum + p.completionPercentage, 0) / allPlans.length)
        : 0;

    // 70-20-10 distribution
    const frameworkStats = {
      experiential: {
        total: allGoals.filter((g) => g.frameworkCategory === "experiential_70").length,
        completed: allGoals.filter((g) => g.frameworkCategory === "experiential_70" && g.status === "completed").length,
      },
      social: {
        total: allGoals.filter((g) => g.frameworkCategory === "social_20").length,
        completed: allGoals.filter((g) => g.frameworkCategory === "social_20" && g.status === "completed").length,
      },
      formal: {
        total: allGoals.filter((g) => g.frameworkCategory === "formal_10").length,
        completed: allGoals.filter((g) => g.frameworkCategory === "formal_10" && g.status === "completed").length,
      },
      // Outside the 70-20-10 shares: initiatives of the plans' self-learning kind, by type of resource.
      selfLearning: {
        total: allGoals.filter((g) => g.frameworkCategory === "self_learning").length,
        completed: allGoals.filter((g) => g.frameworkCategory === "self_learning" && g.status === "completed").length,
        byType: Object.fromEntries(
          RESOURCE_TYPES.map((rt) => [rt, allGoals.filter((g) => g.frameworkCategory === "self_learning" && g.resourceType === rt).length])
        ) as Record<ResourceType, number>,
      },
    };

    // Plans by status
    const statusCounts = {
      in_progress: allPlans.filter((p) => p.status === "in_progress").length,
      under_review: allPlans.filter((p) => p.status === "under_review").length,
      completed: allPlans.filter((p) => p.status === "completed").length,
      draft: allPlans.filter((p) => p.status === "draft").length,
    };

    // Running plans past their planned end date, the most late first (the list shows the first few).
    const today = todayIso();
    const employeeById = new Map(allEmployees.map((e) => [e.id, e]));
    const deptNameById = new Map(allDepts.map((d) => [d.id, d.name]));
    const latePlans = allPlans
      .map((p) => ({ plan: p, late: daysLate(p, today) }))
      .filter((x) => x.late > 0)
      .sort((a, b) => b.late - a.late || a.plan.id - b.plan.id);
    const overduePlanList = latePlans.slice(0, 8).map(({ plan: p, late }) => {
      const emp = employeeById.get(p.employeeId);
      return {
        id: p.id,
        title: p.title,
        employeeName: emp?.name ?? "",
        departmentName: (emp?.departmentId != null ? deptNameById.get(emp.departmentId) : undefined) ?? "",
        status: p.status,
        targetCompletionDate: p.targetCompletionDate,
        daysLate: late,
        completionPercentage: p.completionPercentage,
      };
    });

    // Department breakdown
    const departmentBreakdown = allDepts.map((d) => {
      const deptEmployees = allEmployees.filter((e) => e.departmentId === d.id);
      const empIds = new Set(deptEmployees.map((e) => e.id));
      const deptPlans = allPlans.filter((p) => empIds.has(p.employeeId));
      const deptSpent = deptPlans.reduce((sum, p) => sum + (p.budgetSpent || 0), 0);
      const deptAllocated = deptPlans.reduce((sum, p) => sum + (p.budgetAllocated || 0), 0);
      const deptAvgComp =
        deptPlans.length > 0
          ? Math.round(deptPlans.reduce((sum, p) => sum + p.completionPercentage, 0) / deptPlans.length)
          : 0;

      return {
        id: d.id,
        name: d.name,
        code: d.code,
        budget: d.budget,
        headcount: deptEmployees.length,
        plansCount: deptPlans.length,
        budgetSpent: deptSpent,
        budgetAllocated: deptAllocated,
        avgCompletion: deptAvgComp,
      };
    });

    // Top Skill Gaps
    const skillGaps = allComps
      .map((c) => {
        const assessments = allAssessments.filter((a) => a.competencyId === c.id);
        const count = assessments.length;
        if (count === 0) return null;
        const avgCur = assessments.reduce((s, a) => s + a.currentScore, 0) / count;
        const avgTar = assessments.reduce((s, a) => s + a.targetScore, 0) / count;
        const gap = avgTar - avgCur;
        return {
          id: c.id,
          name: c.name,
          category: c.category,
          avgCurrent: Number(avgCur.toFixed(1)),
          avgTarget: Number(avgTar.toFixed(1)),
          gap: Number(gap.toFixed(1)),
          evaluatedEmployees: count,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null && s.gap > 0)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 5);

    return NextResponse.json({
      totalEmployees,
      totalPlans,
      activePlans,
      completedPlans,
      totalBudgetAllocated,
      totalBudgetSpent,
      avgCompletion,
      frameworkStats,
      statusCounts,
      draftPlans: statusCounts.draft,
      overduePlans: latePlans.length,
      overduePlanList,
      departmentBreakdown,
      skillGaps,
      recentReviews: allReviews,
    });
  } catch (error: unknown) {
    logger.error("Error generating analytics", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
