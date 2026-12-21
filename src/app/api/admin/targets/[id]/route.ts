import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { targetRoles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedCatalogEditor } from "@/lib/auth-check";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const targetId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can modify target roles." },
        { status: 403 }
      );
    }

    const allowed = [
      "title",
      "department",
      "level",
      "coreCompetencies",
      "benchmarkTargetScore",
      "targetAnnualBudget",
      "experienceYears",
      "description",
    ];

    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (key === "benchmarkTargetScore" || key === "targetAnnualBudget") {
          updateData[key] = Number(body[key]);
        } else {
          updateData[key] = body[key];
        }
      }
    }

    const validity = await readValidityChanges(targetRoles, targetId, body);
    if ("response" in validity) return validity.response;
    Object.assign(updateData, validity.changes);

    const updated = await updateReturning(targetRoles, targetId, updateData);

    if (!updated) {
      return NextResponse.json({ error: "Target role not found" }, { status: 404 });
    }

    await auditFromRequest(req, "target_role.update", "target_role", targetId, { fields: Object.keys(updateData) });

    return NextResponse.json(withValidity(updated));
  } catch (error: unknown) {
    logger.error("Error updating target role", error);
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
    const targetId = parseInt(id, 10);

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can delete target roles." },
        { status: 403 }
      );
    }

    await db.delete(targetRoles).where(eq(targetRoles.id, targetId));

    await auditFromRequest(req, "target_role.delete", "target_role", targetId);

    return NextResponse.json({ success: true, message: "Target role deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting target role", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
