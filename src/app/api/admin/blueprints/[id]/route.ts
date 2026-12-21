import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { careerBlueprints } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedCatalogEditor } from "@/lib/auth-check";
import { GOAL_PROBLEM_MESSAGES, checkBlueprintGoals } from "@/lib/self-learning";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const blueprintId = parseInt(id, 10);
    const body = await req.json();

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can modify career blueprints." },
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

    const sentGoals = body.goals !== undefined ? body.goals : body.goalsJson;
    if (sentGoals !== undefined) {
      let goalsList: unknown = sentGoals;
      if (typeof sentGoals === "string") {
        try {
          goalsList = JSON.parse(sentGoals);
        } catch {
          return NextResponse.json({ error: "Goals must be a list.", code: "goals_invalid" }, { status: 400 });
        }
      }
      const checkedGoals = checkBlueprintGoals(goalsList);
      if ("problem" in checkedGoals) {
        return NextResponse.json(
          { error: GOAL_PROBLEM_MESSAGES[checkedGoals.problem], code: checkedGoals.problem, goalIndex: checkedGoals.index },
          { status: 400 }
        );
      }
      updateData.goalsJson = JSON.stringify(checkedGoals.goals);
    }

    const validity = await readValidityChanges(careerBlueprints, blueprintId, body);
    if ("response" in validity) return validity.response;
    Object.assign(updateData, validity.changes);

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
      ...withValidity(updated),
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

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can delete career blueprints." },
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
