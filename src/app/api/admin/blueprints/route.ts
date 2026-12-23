import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { careerBlueprints } from "@/db/schema";
import { desc } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedCatalogEditor, requireSession, requirePrivileged } from "@/lib/auth-check";
import { GOAL_PROBLEM_MESSAGES, checkBlueprintGoals } from "@/lib/self-learning";

/**
 * GET /api/admin/blueprints — all career blueprints, newest first, with `goals` parsed and the validity status.
 *
 * Access: administrators, HR and HR Development (requirePrivileged); only editing is limited to the catalog editors.
 * Returns: 200 [ blueprint + goals + validityStatus + inUse ].
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    const list = await db.select().from(careerBlueprints).orderBy(desc(careerBlueprints.id));

    const formatted = list.map((item) => {
      let goals = [];
      try {
        goals = JSON.parse(item.goalsJson || "[]");
      } catch (e) {
        goals = [];
      }
      return {
        ...withValidity(item),
        goals,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: unknown) {
    logger.error("Error fetching blueprints", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/admin/blueprints — creates a career blueprint.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor). The body is read before the role is checked.
 * Body: { name, targetRole, departmentName } required; optional period, careerVision, strengths, areasForGrowth,
 * budgetAllocated (2500), goals (a list or JSON text, checked by checkBlueprintGoals), active / validFrom / validTo.
 * Effects: audit "blueprint.create".
 * Returns: 201 with the blueprint, its `goals` and validity status.
 * Errors: 400 missing fields, goals that are not a list (goals_invalid) or invalid goals (code and goalIndex), invalid
 * validity fields (code); 403; 500 (also for a body that is not JSON).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      name,
      targetRole,
      departmentName,
      period = "Annual 2026",
      careerVision = "",
      strengths = "",
      areasForGrowth = "",
      budgetAllocated = 2500,
      goals = [],
    } = body;

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can create career blueprints." },
        { status: 403 }
      );
    }

    if (!name || !targetRole || !departmentName) {
      return NextResponse.json(
        { error: "Name, target role, and department are required" },
        { status: 400 }
      );
    }

    // The goals may come as a list or as JSON text; the category and the (optional) self-learning resource are checked.
    let goalsList: unknown = goals;
    if (typeof goals === "string") {
      try {
        goalsList = JSON.parse(goals);
      } catch {
        return NextResponse.json({ error: "Goals must be a list.", code: "goals_invalid" }, { status: 400 });
      }
    }
    const checkedGoals = checkBlueprintGoals(goalsList || []);
    if ("problem" in checkedGoals) {
      return NextResponse.json(
        { error: GOAL_PROBLEM_MESSAGES[checkedGoals.problem], code: checkedGoals.problem, goalIndex: checkedGoals.index },
        { status: 400 }
      );
    }
    const goalsJson = JSON.stringify(checkedGoals.goals);

    const validity = await readValidityChanges(careerBlueprints, null, body);
    if ("response" in validity) return validity.response;

    const created = await insertReturning(careerBlueprints, {
        ...validity.changes,
        name,
        targetRole,
        departmentName,
        period,
        careerVision,
        strengths,
        areasForGrowth,
        budgetAllocated: Number(budgetAllocated) || 2500,
        goalsJson,
      });

    await auditFromRequest(req, "blueprint.create", "blueprint", created.id);

    return NextResponse.json(
      {
        ...withValidity(created),
        goals: checkedGoals.goals,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    logger.error("Error creating blueprint", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
