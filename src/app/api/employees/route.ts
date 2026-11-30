import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments, developmentPlans } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get("departmentId");

    const query = db
      .select({
        id: employees.id,
        name: employees.name,
        email: employees.email,
        role: employees.role,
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
      .orderBy(employees.name);

    const empList = departmentId && departmentId !== "all"
      ? await query.where(eq(employees.departmentId, parseInt(departmentId, 10)))
      : await query;

    const allPlans = await db.select().from(developmentPlans);

    const result = empList.map((emp) => {
      const userPlans = allPlans.filter((p) => p.employeeId === emp.id);
      return {
        ...emp,
        plansCount: userPlans.length,
        activePlan: userPlans.find((p) => p.status === "in_progress" || p.status === "under_review"),
      };
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error fetching employees:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email, departmentId, title, level = "Mid-Level", managerName = "", bio = "", userRole } = body;

    if (!isAuthorizedAdminOrHr(req, userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can onboard team members." },
        { status: 403 }
      );
    }

    if (!name || !email || !title) {
      return NextResponse.json(
        { error: "Name, email, and title are required" },
        { status: 400 }
      );
    }

    const [newEmp] = await db
      .insert(employees)
      .values({
        name,
        email,
        departmentId: departmentId ? parseInt(departmentId, 10) : null,
        title,
        level,
        managerName,
        bio,
        avatarUrl: `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=256&h=256&q=80`,
        status: "active",
      })
      .returning();

    return NextResponse.json(newEmp, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating employee:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
