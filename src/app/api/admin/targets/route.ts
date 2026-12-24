import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { targetRoles } from "@/db/schema";
import { desc } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedCatalogEditor, requireCatalogEditor, requireSession } from "@/lib/auth-check";

/**
 * GET /api/admin/targets — all target roles, newest first, each with its validity status.
 *
 * Access: administrators and HR Development (requireCatalogEditor).
 * Returns: 200 [ target role + validityStatus + inUse ].
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireCatalogEditor(req);
    if ("response" in auth) return auth.response;

    const list = await db.select().from(targetRoles).orderBy(desc(targetRoles.id));
    return NextResponse.json(list.map((t) => withValidity(t)));
  } catch (error: unknown) {
    logger.error("Error fetching target roles", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/admin/targets — creates a target role.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor). The body is read before the role is checked.
 * Body: { title, department } required; optional level ("Senior"), coreCompetencies, benchmarkTargetScore (4),
 * targetAnnualBudget (2500), experienceYears, description, and active / validFrom / validTo (see catalog-validity).
 * Effects: audit "target_role.create".
 * Returns: 201 with the role and its validity status.
 * Errors: 400 missing title or department, or invalid validity fields (code); 403; 500 (also for a body that is not JSON).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      department,
      level = "Senior",
      coreCompetencies = "",
      benchmarkTargetScore = 4,
      targetAnnualBudget = 2500,
      experienceYears = "3-5 years",
      description = "",
    } = body;

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can add target roles." },
        { status: 403 }
      );
    }

    if (!title || !department) {
      return NextResponse.json(
        { error: "Target role title and department are required" },
        { status: 400 }
      );
    }

    const validity = await readValidityChanges(targetRoles, null, body);
    if ("response" in validity) return validity.response;

    const created = await insertReturning(targetRoles, {
        ...validity.changes,
        title,
        department,
        level,
        coreCompetencies,
        benchmarkTargetScore: Number(benchmarkTargetScore) || 4,
        targetAnnualBudget: Number(targetAnnualBudget) || 2500,
        experienceYears,
        description,
      });

    await auditFromRequest(req, "target_role.create", "target_role", created.id);

    return NextResponse.json(withValidity(created), { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating target role", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
