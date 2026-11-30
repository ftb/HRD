import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { planReviews, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = parseInt(id, 10);
    const body = await req.json();

    const {
      reviewerName,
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

    const [newReview] = await db
      .insert(planReviews)
      .values({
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
      })
      .returning();

    // Touch plan's updatedAt
    await db
      .update(developmentPlans)
      .set({ updatedAt: new Date() })
      .where(eq(developmentPlans.id, planId));

    return NextResponse.json(newReview, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating review:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
