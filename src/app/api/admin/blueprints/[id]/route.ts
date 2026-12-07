import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { careerBlueprints } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const blueprintId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can modify career blueprints." },
        { status: 403 }
      );
    }

    const allowed = [
      "name",
      "targetRole",
      "departmentName",
      "period",
      "careerVision",
      "strengths",
      "areasForGrowth",
      "budgetAllocated",
    ];

    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (key === "budgetAllocated") {
          updateData[key] = Number(body[key]);
        } else {
          updateData[key] = body[key];
        }
      }
    }

    if (body.goals !== undefined) {
      updateData.goalsJson = typeof body.goals === "string" ? body.goals : JSON.stringify(body.goals);
    } else if (body.goalsJson !== undefined) {
      updateData.goalsJson = body.goalsJson;
    }

    const updated = await updateReturning(careerBlueprints, blueprintId, updateData);

    if (!updated) {
      return NextResponse.json({ error: "Blueprint not found" }, { status: 404 });
    }

    let parsedGoals = [];
    try {
      parsedGoals = JSON.parse(updated.goalsJson || "[]");
    } catch {
      parsedGoals = [];
    }

    await auditFromRequest(req, "blueprint.update", "blueprint", blueprintId, { fields: Object.keys(updateData) });
    return NextResponse.json({
      ...updated,
      goals: parsedGoals,
    });
  } catch (error: unknown) {
    logger.error("Error updating blueprint", error);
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
    const blueprintId = parseInt(id, 10);

    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can delete career blueprints." },
        { status: 403 }
      );
    }

    await db.delete(careerBlueprints).where(eq(careerBlueprints.id, blueprintId));

    await auditFromRequest(req, "blueprint.delete", "blueprint", blueprintId);

    return NextResponse.json({ success: true, message: "Blueprint deleted" });
  } catch (error: unknown) {
    logger.error("Error deleting blueprint", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
