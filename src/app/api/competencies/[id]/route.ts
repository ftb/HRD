import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { competencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedCatalogEditor } from "@/lib/auth-check";

/**
 * PATCH /api/competencies/{id} — changes a competency.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anybody else gets 403.
 * Path: id — the competency.
 * Body: any of `name`, `category`, `description`, `benchmarks`, `active`, `validFrom`, `validTo` (a date is cleared with null
 * or ""); other fields are ignored. The validity dates are checked together with the stored ones.
 * Effects: audit `competency.update` with the names of the fields written.
 * Returns: 200 with the competency and its validity status.
 * Errors: 403; 400 with `code` `active_invalid`, `from_invalid`, `to_invalid` or `to_before_from`; 404 when it does not
 * exist; 500.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const compId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can modify competencies." },
        { status: 403 }
      );
    }

    const allowed = ["name", "category", "description", "benchmarks"];
    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    const validity = await readValidityChanges(competencies, compId, body);
    if ("response" in validity) return validity.response;
    Object.assign(updateData, validity.changes);

    const updated = await updateReturning(competencies, compId, updateData);

    if (!updated) {
      return NextResponse.json({ error: "Competency not found" }, { status: 404 });
    }

    await auditFromRequest(req, "competency.update", "competency", compId, { fields: Object.keys(updateData) });

    return NextResponse.json(withValidity(updated));
  } catch (error: unknown) {
    logger.error("Error updating competency", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/competencies/{id} — removes a competency from the catalog.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anybody else gets 403.
 * Path: id — the competency. A competency that does not exist is not an error (the answer is the same).
 * Effects: audit `competency.delete`; the assessments of it go with it (database cascade).
 * Returns: 200 `{ success: true, message }`.
 * Errors: 403; 500.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const compId = parseInt(id, 10);

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can delete competencies." },
        { status: 403 }
      );
    }

    await db.delete(competencies).where(eq(competencies.id, compId));

    await auditFromRequest(req, "competency.delete", "competency", compId);

    return NextResponse.json({ success: true, message: "Competency deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting competency", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
