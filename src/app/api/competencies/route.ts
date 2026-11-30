import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { competencies, employeeCompetencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function GET() {
  try {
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
        ...comp,
        assessedEmployeesCount: count,
        avgCurrentScore: avgCurrent,
        avgTargetScore: avgTarget,
        gapScore: gap > 0 ? gap : 0,
      };
    });

    return NextResponse.json(withStats);
  } catch (error: unknown) {
    console.error("Error fetching competencies:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, category, description, benchmarks, userRole } = body;

    if (!isAuthorizedAdminOrHr(req, userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can add competencies." },
        { status: 403 }
      );
    }

    if (!name || !category || !description) {
      return NextResponse.json(
        { error: "Name, category, and description are required" },
        { status: 400 }
      );
    }

    const [newComp] = await db
      .insert(competencies)
      .values({
        name,
        category,
        description,
        benchmarks: benchmarks || "",
      })
      .returning();

    return NextResponse.json(newComp, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating competency:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
