import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { departments, employees, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedCatalogEditor, requireSession, requirePrivileged } from "@/lib/auth-check";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    const allDepts = await db.select().from(departments);
    const allEmps = await db.select().from(employees);
    const allPlans = await db.select().from(developmentPlans);

    const data = allDepts.map((d) => {
      const deptEmployees = allEmps.filter((e) => e.departmentId === d.id);
      const deptEmpIds = new Set(deptEmployees.map((e) => e.id));
      const deptPlans = allPlans.filter((p) => deptEmpIds.has(p.employeeId));
      const totalBudgetSpent = deptPlans.reduce((sum, p) => sum + (p.budgetSpent || 0), 0);
      const avgCompletion =
        deptPlans.length > 0
          ? Math.round(deptPlans.reduce((sum, p) => sum + p.completionPercentage, 0) / deptPlans.length)
          : 0;

      return {
        ...d,
        headcount: deptEmployees.length,
        plansCount: deptPlans.length,
        totalBudgetSpent,
        avgCompletion,
      };
    });

    return NextResponse.json(data);
  } catch (error: unknown) {
    logger.error("Error fetching departments", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, code, budget, description, icon } = body;

    if (!(await isAuthorizedCatalogEditor(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only administrators and HR Development can add departments." },
        { status: 403 }
      );
    }

    if (!name || !code) {
      return NextResponse.json(
        { error: "Department name and code are required" },
        { status: 400 }
      );
    }

    const newDept = await insertReturning(departments, {
        name,
        code: code.trim().toUpperCase(),
        budget: Number(budget) || 25000,
        description: description || "",
        icon: icon || "Briefcase",
      });

    await auditFromRequest(req, "department.create", "department", newDept.id);

    return NextResponse.json(newDept, { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating department", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
