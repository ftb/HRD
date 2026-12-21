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
