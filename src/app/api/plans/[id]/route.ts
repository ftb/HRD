import { logger } from "@/lib/logger";
import { notifyPlanEvent } from "@/lib/notifications";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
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
import { visibleCatalogItems } from "@/lib/catalog-validity";
import { isAuthorizedAdminOrHr, isPrivilegedRole, requireSession } from "@/lib/auth-check";
import { getEmployeeRef } from "@/lib/employee-fields";
import { PLAN_REVIEW_REQUIRED_MESSAGE, planPermissions } from "@/lib/plan-permissions";
import { PLAN_DATES_MESSAGES, planDatesProblem } from "@/lib/plan-dates";
import { INVALID_TRANSITION_MESSAGE, isPlanStatus, statusTransition } from "@/lib/plan-status";
import { ANOTHER_PLAN_IN_PROGRESS_CODE, anotherPlanInProgressMessage, findOtherPlanInProgress } from "@/lib/plan-single";

const ALLOWED_PLAN_FIELDS = [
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

/**
 * GET /api/plans/{id} — one plan with its goals, reviews and the employee's competencies.
 *
 * Access: a signed-in user who may view the plan: its employee, the employee's direct manager, administrators, HR and HR Development.
 * Path: id — the plan.
 * Returns: 200 the plan with the employee and department data, `permissions` (what the caller may do now), `completionPercentage`
 * (worked out from the goals), `calculatedBudgetSpent` (sum of the goal costs), `totalGoals`, `completedGoals`, `goals`, `reviews`
 * (newest first) and `competencies` (a competency that is not in use is left out for managers and employees; the others see it
 * with its `validityStatus`).
 * Errors: 400 invalid id; 404 plan not found; 403 not allowed to view it, or `PASSWORD_CHANGE_REQUIRED`; 401; 500.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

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
      .where(eq(developmentPlans.id, planId));

    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // Visible to the plan's employee, their manager, administrators and HR only.
    const owner = { id: plan.employeeId, managerId: plan.employeeManagerId };
    const permissions = planPermissions(session, owner, plan.status);
    if (!permissions.canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { employeeManagerId: _mid, ...planPublic } = plan;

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
        active: competencies.active,
        validFrom: competencies.validFrom,
        validTo: competencies.validTo,
        currentScore: employeeCompetencies.currentScore,
        targetScore: employeeCompetencies.targetScore,
        notes: employeeCompetencies.notes,
      })
      .from(employeeCompetencies)
      .innerJoin(competencies, eq(employeeCompetencies.competencyId, competencies.id))
      .where(eq(employeeCompetencies.employeeId, plan.employeeId));

    // A competency that is not in use is shown only to administrators, HR and HR Development.
    const visibleCompetencies = visibleCatalogItems(userCompetencies, session.role);

    const totalGoals = goals.length;
    const completedGoals = goals.filter((g) => g.status === "completed").length;
    const calcPercentage = totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0;
    const calcSpent = goals.reduce((acc, g) => acc + (g.cost || 0), 0);

    return NextResponse.json({
      ...planPublic,
      permissions,
      completionPercentage: calcPercentage,
      calculatedBudgetSpent: calcSpent,
      totalGoals,
      completedGoals,
      goals,
      reviews,
      competencies: visibleCompetencies,
    });
  } catch (error: unknown) {
    logger.error("Error fetching plan detail", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/plans/{id} — changes a plan: its fields, its status, or one of the two signatures.
 *
 * Access: a signed-in user who may view the plan; each field needs its own permission (planPermissions): `status` needs
 * canChangeStatus, `managerSignoff` canSignAsManager, `employeeSignoff` canSignAsEmployee, every other field canEditPlan
 * (administrators, HR and HR Development, and only while the plan is a draft or under review). Others get 403.
 * Path: id — the plan.
 * Body: any of `title`, `period`, `targetRole`, `status`, `priority`, `careerVision`, `strengths`, `areasForGrowth`,
 * `budgetAllocated`, `budgetSpent`, `mentorName`, `mentorTitle`, `completionPercentage`, `startDate`, `targetCompletionDate`,
 * `managerSignoff`, `employeeSignoff`; other fields are ignored.
 * Rules: the status changes follow src/lib/plan-status.ts; a signature given cannot be withdrawn and keeps its first date; a
 * draft starts by itself (in_progress) when both signatures are in; the dates stay in order and the end date cannot be removed;
 * a person has one plan in progress at a time (see plan-single.ts). A refused request records nothing.
 * Effects: audit `plan.update`; notification when a plan starts or when someone signs.
 * Returns: 200 with the updated plan row.
 * Errors: 400 `invalid_status`, or a dates `code` (`end_required`, `end_invalid`, `start_invalid`, `end_before_start`), invalid id;
 * 403 for a field the caller may not change, or `status_change_forbidden` (a step reserved to HR and administrators);
 * 404 plan not found; 409 `plan_review_required` (a started plan must be put under review before it is edited),
 * `invalid_status_transition`, a signature withdrawn, or `plan_in_progress_exists` with `otherPlanId` and `otherPlanTitle`;
 * 401; 500.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const planId = parseInt(id, 10);
    if (Number.isNaN(planId)) {
      return NextResponse.json({ error: "Invalid plan ID" }, { status: 400 });
    }

    const [planRow] = await db
      .select({
        employeeId: developmentPlans.employeeId,
        status: developmentPlans.status,
        startDate: developmentPlans.startDate,
        targetCompletionDate: developmentPlans.targetCompletionDate,
        managerSignoff: developmentPlans.managerSignoff,
        employeeSignoff: developmentPlans.employeeSignoff,
        managerSignedAt: developmentPlans.managerSignedAt,
        employeeSignedAt: developmentPlans.employeeSignedAt,
      })
      .from(developmentPlans)
      .where(eq(developmentPlans.id, planId));
    if (!planRow) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const owner = await getEmployeeRef(planRow.employeeId);
    const perms = owner ? planPermissions(session, owner, planRow.status) : null;
    if (!perms || !perms.canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();

    // Which permission each field needs. Anything not listed here (plan structure, budget, vision,
    // dates, mentor, ...) needs canEditPlan, i.e. administrator or HR director.
    const requiredFor = (field: string): keyof typeof perms => {
      if (field === "status") return "canChangeStatus";
      if (field === "managerSignoff") return "canSignAsManager";
      if (field === "employeeSignoff") return "canSignAsEmployee";
      return "canEditPlan";
    };
    if (body.status !== undefined && !isPlanStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status", code: "invalid_status" }, { status: 400 });
    }
    // HR and administrators may change the plan itself only in a draft or under review: a started plan has to be put
    // under review first (a clear answer, not a bare 403, because they would be allowed after that step).
    if (
      perms.needsReviewToEdit &&
      Object.keys(body).some((f) => ALLOWED_PLAN_FIELDS.includes(f) && body[f] !== undefined && requiredFor(f) === "canEditPlan")
    ) {
      return NextResponse.json({ error: PLAN_REVIEW_REQUIRED_MESSAGE, code: "plan_review_required" }, { status: 409 });
    }
    const denied = Object.keys(body).filter(
      (field) => ALLOWED_PLAN_FIELDS.includes(field) && body[field] !== undefined && !perms[requiredFor(field)]
    );
    if (denied.length > 0) {
      return NextResponse.json(
        { error: `Forbidden: you cannot change ${denied.join(", ")} on this plan.` },
        { status: 403 }
      );
    }

    // The statuses follow one another in a fixed order (src/lib/plan-status.ts); some steps are for HR and
    // administrators only (under review, and reopening a completed plan).
    if (body.status !== undefined) {
      const step = statusTransition(planRow.status, body.status, isPrivilegedRole(session.role));
      if (step === "forbidden") {
        return NextResponse.json(
          { error: "Forbidden: only HR and administrators can make this status change.", code: "status_change_forbidden" },
          { status: 403 }
        );
      }
      if (step === "invalid") {
        return NextResponse.json({ error: INVALID_TRANSITION_MESSAGE, code: "invalid_status_transition" }, { status: 409 });
      }
    }

    // Signatures are final: a given signature cannot be withdrawn (not even by HR or an administrator).
    const withdrawn = (["managerSignoff", "employeeSignoff"] as const).filter(
      (field) => body[field] === false && planRow[field]
    );
    if (withdrawn.length > 0) {
      return NextResponse.json({ error: "A signature cannot be withdrawn once it has been given." }, { status: 409 });
    }

    // The planned end date cannot be removed, and the dates stay in order. A plan that has no end date yet
    // (created before it was required) is only checked when its dates are touched.
    if (body.targetCompletionDate !== undefined || body.startDate !== undefined) {
      const datesProblem = planDatesProblem(
        body.startDate !== undefined ? body.startDate : planRow.startDate,
        body.targetCompletionDate !== undefined ? body.targetCompletionDate : planRow.targetCompletionDate
      );
      if (datesProblem) {
        return NextResponse.json({ error: PLAN_DATES_MESSAGES[datesProblem], code: datesProblem }, { status: 400 });
      }
    }

    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of ALLOWED_PLAN_FIELDS) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    // Each new signature records its date; one that was already given keeps its original date.
    const now = Date.now();
    for (const [field, signedAt] of [
      ["managerSignoff", "managerSignedAt"],
      ["employeeSignoff", "employeeSignedAt"],
    ] as const) {
      if (updateData[field] === true && !planRow[field]) updateData[signedAt] = now;
      if (updateData[field] !== undefined && updateData[field] === planRow[field]) delete updateData[field];
    }

    // A draft plan starts as soon as both signatures are in, unless this request sets the status itself.
    if (planRow.status === "draft" && updateData.status === undefined) {
      const managerSigned = updateData.managerSignoff ?? planRow.managerSignoff;
      const employeeSigned = updateData.employeeSignoff ?? planRow.employeeSignoff;
      if (managerSigned && employeeSigned) updateData.status = "in_progress";
    }

    // A person has one plan in progress at a time: whatever puts this one in progress (the status chosen, a plan
    // reopened or taken out of review, or the second signature of a draft) is refused while another one is.
    if (updateData.status === "in_progress" && planRow.status !== "in_progress") {
      const other = await findOtherPlanInProgress(planRow.employeeId, planId);
      if (other) {
        return NextResponse.json(
          { error: anotherPlanInProgressMessage(other.title), code: ANOTHER_PLAN_IN_PROGRESS_CODE, otherPlanId: other.id, otherPlanTitle: other.title },
          { status: 409 }
        );
      }
    }

    const updated = await updateReturning(developmentPlans, planId, updateData);

    // Notify: one who signs tells the other, and a draft that starts tells both.
    const signedNow = (["employee", "manager"] as const).filter(
      (by) => updateData[`${by}SignedAt`] !== undefined
    );
    if (planRow.status === "draft" && updateData.status === "in_progress") {
      notifyPlanEvent(planId, { type: "started" });
    } else {
      for (const by of signedNow) {
        const otherSigned = by === "employee" ? planRow.managerSignoff : planRow.employeeSignoff;
        notifyPlanEvent(planId, { type: "signed", by, otherAlreadySigned: Boolean(otherSigned) });
      }
    }

    const { updatedAt: _u, ...changes } = updateData;
    await recordAudit(session, "plan.update", "plan", planId, {
      // Values are kept for the short workflow fields; free text and numbers are logged by name only.
      fields: Object.keys(changes),
      ...Object.fromEntries(["status", "managerSignoff", "employeeSignoff"].filter((k) => k in changes).map((k) => [k, changes[k]])),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    logger.error("Error updating plan", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/plans/{id} — deletes a plan with its goals and reviews.
 *
 * Access: administrators, HR and HR Development (isAuthorizedAdminOrHr); anybody else gets 403.
 * Path: id — the plan. A plan that does not exist is not an error (the answer is the same).
 * Effects: audit `plan.delete`.
 * Returns: 200 `{ success: true, message }`.
 * Errors: 403; 500.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);

    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can delete development plans." },
        { status: 403 }
      );
    }

    await db.delete(developmentPlans).where(eq(developmentPlans.id, planId));
    await auditFromRequest(req, "plan.delete", "plan", planId);

    return NextResponse.json({ success: true, message: "Plan deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting plan", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
