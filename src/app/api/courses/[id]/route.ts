import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { trainingCourses } from "@/db/schema";
import { eq } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedCatalogEditor } from "@/lib/auth-check";

/**
 * PATCH /api/courses/{id} — changes a course.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anybody else gets 403.
 * Path: id — the course.
 * Body: any of `title`, `provider`, `category`, `frameworkCategory`, `durationHours`, `cost`, `level`, `description`,
 * `skillsCovered`, `certificationOffered`, `url`, `active`, `validFrom`, `validTo` (a date is cleared with null or "");
 * other fields are ignored.
 * Effects: audit `course.update` with the names of the fields written.
 * Returns: 200 with the course and its validity status.
 * Errors: 403; 400 with `code` `active_invalid`, `from_invalid`, `to_invalid` or `to_before_from`; 404 when it does not
 * exist; 500.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const courseId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can modify training courses." },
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

    const validity = await readValidityChanges(trainingCourses, courseId, body);
    if ("response" in validity) return validity.response;
    Object.assign(updateData, validity.changes);

    const updated = await updateReturning(trainingCourses, courseId, updateData);

    if (!updated) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    await auditFromRequest(req, "course.update", "course", courseId, { fields: Object.keys(updateData) });

    return NextResponse.json(withValidity(updated));
  } catch (error: unknown) {
    logger.error("Error updating course", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/courses/{id} — removes a course from the catalog.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anybody else gets 403.
 * Path: id — the course. A course that does not exist is not an error (the answer is the same).
 * Effects: audit `course.delete`.
 * Returns: 200 `{ success: true, message }`.
 * Errors: 403; 500.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const courseId = parseInt(id, 10);

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can delete training courses." },
        { status: 403 }
      );
    }

    await db.delete(trainingCourses).where(eq(trainingCourses.id, courseId));

    await auditFromRequest(req, "course.delete", "course", courseId);

    return NextResponse.json({ success: true, message: "Course deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting course", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
