import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { competencies, employeeCompetencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedCatalogEditor, requireSession, requirePrivileged } from "@/lib/auth-check";

/**
 * GET /api/competencies — the competency catalog with assessment statistics.
 *
 * Access: administrators, HR and HR Development (requirePrivileged).
 * Returns: 200, every competency with its validity (`active`, `validFrom`, `validTo`, `validityStatus`, `inUse`) and, over
 * all the assessments of it: `assessedEmployeesCount`, `avgCurrentScore`, `avgTargetScore` (one decimal) and `gapScore`
 * (target minus current, never negative).
 * Errors: 401 / 403 when not allowed; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    const allCompetencies = await db.select().from(competencies);
    const allAssessments = await db.select().from(employeeCompetencies);

    const withStats = allCompetencies.map((comp) => {
      const records = allAssessments.filter((a) => a.competencyId === comp.id);
      const count = records.length;
      const avgCurrent =
        count > 0 ? Number((records.reduce((sum, r) => sum + r.currentScore, 0) / count).toFixed(1)) : 0;
      const avgTarget =
        count > 0 ? Number((records.reduce((sum, r) => sum + r.targetScore, 0) / count).toFixed(1)) : 0;
      const gap = Number((avgTarget - avgCurrent).toFixed(1));

      return {
        ...withValidity(comp),
        assessedEmployeesCount: count,
        avgCurrentScore: avgCurrent,
        avgTargetScore: avgTarget,
        gapScore: gap > 0 ? gap : 0,
      };
    });

    return NextResponse.json(withStats);
  } catch (error: unknown) {
    logger.error("Error fetching competencies", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/competencies — adds a competency to the catalog.
 *
 * Access: administrators and HR Development (isAuthorizedCatalogEditor); anybody else, signed in or not, gets 403.
 * Body: `{ name, category, description }` (all required), `benchmarks?` (level guidelines, default ""), and the optional
 * `active`, `validFrom`, `validTo` (see catalog-validity.ts).
 * Effects: audit `competency.create`.
 * Returns: 201 with the competency and its validity status.
 * Errors: 403; 400 when name, category or description is missing, or `code` `active_invalid`, `from_invalid`,
 * `to_invalid`, `to_before_from` for the validity fields; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, category, description, benchmarks } = body;

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can add competencies." },
        { status: 403 }
      );
    }

    if (!name || !category || !description) {
      return NextResponse.json(
        { error: "Name, category, and description are required" },
        { status: 400 }
      );
    }

    const validity = await readValidityChanges(competencies, null, body);
    if ("response" in validity) return validity.response;

    const newComp = await insertReturning(competencies, {
        ...validity.changes,
        name,
        category,
        description,
        benchmarks: benchmarks || "",
      });

    await auditFromRequest(req, "competency.create", "competency", newComp.id);

    return NextResponse.json(withValidity(newComp), { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating competency", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
