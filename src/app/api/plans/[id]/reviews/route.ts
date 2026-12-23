import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { planReviews, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth-check";
import { getEmployeeRef } from "@/lib/employee-fields";
import { planPermissions } from "@/lib/plan-permissions";
import { employees } from "@/db/schema";

/**
 * POST /api/plans/{id}/reviews — records a review of a plan.
 *
 * Access: signed-in, and `canAddReview` on the plan: the employee's direct manager, or HR, HR Development and
 * administrators; not while the plan is under review or completed (except for the HR roles).
 * Path: `id` — the plan id.
 * Body: `{ feedback (required), reviewerRole (default "Manager"), reviewDate (default today, YYYY-MM-DD),
 * overallRating (default "On Track"), keyAchievements, employeeReflections, nextMilestones, status (default
 * "completed") }`. The reviewer's name is always the signed-in person's; a name sent by the client is ignored.
 * Effects: the plan's `updatedAt` is touched; audit `review.create`.
 * Returns: 201 with the created review.
 * Errors: 400 invalid plan id; 400 "Reviewer name and feedback are required"; 404 plan not found; 403 not allowed to
 * add reviews; 401, 403 `PASSWORD_CHANGE_REQUIRED`; 500 (also for a body that is not valid JSON).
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
    const planId = parseInt(id, 10);
    if (Number.isNaN(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const [plan] = await db
      .select({ employeeId: developmentPlans.employeeId, status: developmentPlans.status })
      .from(developmentPlans)
      .where(eq(developmentPlans.id, planId));
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // Reviews may be added by the employee's manager, administrators and HR.
    const owner = await getEmployeeRef(plan.employeeId);
    if (!owner || !planPermissions(session, owner, plan.status).canAddReview) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();

    // The reviewer is the signed-in user; a name sent by the client is ignored.
    const [reviewer] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, session.uid));
    const reviewerName = reviewer?.name;

    const {
      reviewerRole = "Manager",
      reviewDate = new Date().toISOString().split("T")[0],
      overallRating = "On Track",
      keyAchievements = "",
      feedback,
      employeeReflections = "",
      nextMilestones = "",
      status = "completed",
    } = body;

    if (!reviewerName || !feedback) {
      return NextResponse.json(
        { error: "Reviewer name and feedback are required" },
        { status: 400 }
      );
    }

    const newReview = await insertReturning(planReviews, {
        planId,
        reviewerName,
        reviewerRole,
        reviewDate,
        overallRating,
        keyAchievements,
        feedback,
        employeeReflections,
        nextMilestones,
        status,
      });

    // Touch plan's updatedAt
    await db
      .update(developmentPlans)
      .set({ updatedAt: new Date() })
      .where(eq(developmentPlans.id, planId));

    await recordAudit(session, "review.create", "review", newReview.id, { planId });
    return NextResponse.json(newReview, { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating review", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
