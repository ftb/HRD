import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { trainingCourses } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const courseId = parseInt(id, 10);
    const body = await req.json();

    if (!isAuthorizedAdminOrHr(req, body.userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can modify training courses." },
        { status: 403 }
      );
    }

    const allowed = [
      "title",
      "provider",
      "category",
      "frameworkCategory",
      "durationHours",
      "cost",
      "level",
      "description",
      "skillsCovered",
      "certificationOffered",
      "url",
    ];

    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (key === "durationHours" || key === "cost") {
          updateData[key] = Number(body[key]);
        } else if (key === "certificationOffered") {
          updateData[key] = Boolean(body[key]);
        } else {
          updateData[key] = body[key];
        }
      }
    }

    const [updated] = await db
      .update(trainingCourses)
      .set(updateData)
      .where(eq(trainingCourses.id, courseId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Error updating course:", error);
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
    const courseId = parseInt(id, 10);
    const roleHeader = req.headers.get("x-user-role");

    if (!isAuthorizedAdminOrHr(req, roleHeader || undefined)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can delete training courses." },
        { status: 403 }
      );
    }

    await db.delete(trainingCourses).where(eq(trainingCourses.id, courseId));

    return NextResponse.json({ success: true, message: "Course deleted" });
  } catch (error: unknown) {
    console.error("Error deleting course:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
