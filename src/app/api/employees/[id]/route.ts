import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  employees,
  departments,
  developmentPlans,
  employeeCompetencies,
  competencies,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const employeeId = parseInt(id, 10);

    const [emp] = await db
      .select({
        id: employees.id,
        name: employees.name,
        email: employees.email,
        role: employees.role,
        preferredLanguage: employees.preferredLanguage,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        title: employees.title,
        level: employees.level,
        managerId: employees.managerId,
        managerName: employees.managerName,
        avatarUrl: employees.avatarUrl,
        hireDate: employees.hireDate,
        bio: employees.bio,
        phone: employees.phone,
        location: employees.location,
        linkedinUrl: employees.linkedinUrl,
        githubUrl: employees.githubUrl,
        portfolioUrl: employees.portfolioUrl,
        workExperience: employees.workExperience,
        education: employees.education,
        certifications: employees.certifications,
        skills: employees.skills,
        spokenLanguages: employees.spokenLanguages,
        status: employees.status,
        createdAt: employees.createdAt,
        updatedAt: employees.updatedAt,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, employeeId));

    if (!emp) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    // Get competencies
    const userCompetencies = await db
      .select({
        id: employeeCompetencies.id,
        competencyId: competencies.id,
        name: competencies.name,
        category: competencies.category,
        description: competencies.description,
        currentScore: employeeCompetencies.currentScore,
        targetScore: employeeCompetencies.targetScore,
        notes: employeeCompetencies.notes,
        lastAssessedDate: employeeCompetencies.lastAssessedDate,
      })
      .from(employeeCompetencies)
      .innerJoin(competencies, eq(employeeCompetencies.competencyId, competencies.id))
      .where(eq(employeeCompetencies.employeeId, employeeId));

    // Get development plans
    const plans = await db
      .select()
      .from(developmentPlans)
      .where(eq(developmentPlans.employeeId, employeeId))
      .orderBy(desc(developmentPlans.createdAt));

    return NextResponse.json({
      ...emp,
      competencies: userCompetencies,
      developmentPlans: plans,
    });
  } catch (error: unknown) {
    console.error("Error fetching employee:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    const body = await req.json();

    const allowed = [
      "name",
      "bio",
      "title",
      "preferredLanguage",
      "password",
      "avatarUrl",
      "status",
      "phone",
      "location",
      "linkedinUrl",
      "githubUrl",
      "portfolioUrl",
      "workExperience",
      "education",
      "certifications",
      "skills",
      "spokenLanguages",
    ];

    const updateData: Record<string, any> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (
          ["workExperience", "education", "certifications", "spokenLanguages", "skills"].includes(key) &&
          typeof body[key] === "object"
        ) {
          updateData[key] = JSON.stringify(body[key]);
        } else {
          updateData[key] = body[key];
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "No fields provided to update" }, { status: 400 });
    }

    await db
      .update(employees)
      .set(updateData)
      .where(eq(employees.id, employeeId));

    const [updated] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId));

    if (!updated) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const { password: _, ...safeEmployee } = updated;

    return NextResponse.json(safeEmployee);
  } catch (error: unknown) {
    console.error("Error updating employee profile:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
