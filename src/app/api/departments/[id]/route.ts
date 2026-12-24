import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { departments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedCatalogEditor } from "@/lib/auth-check";

/**
 * PATCH /api/departments/{id} — edits a department.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anyone else gets 403.
 * Path / Body: `id` — the department id; any of `name`, `code` (trimmed, upper case), `budget` (number),
 * `description`, `icon`.
 * Effects: audit `department.update` (changed fields).
 * Returns: 200, the updated department.
 * Errors: 403 not allowed; 404 no such department; 500 unexpected failure (also an invalid JSON body).
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deptId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can modify departments." },
        { status: 403 }
      );
    }

    const allowed = ["name", "code", "budget", "description", "icon"];
    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (key === "budget") {
          updateData[key] = Number(body[key]);
        } else if (key === "code") {
          updateData[key] = body[key].trim().toUpperCase();
        } else {
          updateData[key] = body[key];
        }
      }
    }

    const updated = await updateReturning(departments, deptId, updateData);

    if (!updated) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 });
    }

    await auditFromRequest(req, "department.update", "department", deptId, { fields: Object.keys(updateData) });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    logger.error("Error updating department", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/departments/{id} — deletes a department.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anyone else gets 403.
 * Path: `id` — the department id.
 * Effects: deletes the row if it exists (no error when it does not); audit `department.delete`.
 * Returns: 200, `{ success: true, message }`.
 * Errors: 403 not allowed; 500 unexpected failure (for example when the database refuses the deletion).
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deptId = parseInt(id, 10);

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can delete departments." },
        { status: 403 }
      );
    }

    await db.delete(departments).where(eq(departments.id, deptId));

    await auditFromRequest(req, "department.delete", "department", deptId);

    return NextResponse.json({ success: true, message: "Department deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting department", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
