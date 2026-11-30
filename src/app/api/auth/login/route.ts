import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const [user] = await db
      .select({
        id: employees.id,
        name: employees.name,
        email: employees.email,
        role: employees.role,
        preferredLanguage: employees.preferredLanguage,
        password: employees.password,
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
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.email, email.trim().toLowerCase()));

    if (!user) {
      return NextResponse.json(
        { error: "No employee profile found with this corporate email address." },
        { status: 401 }
      );
    }

    // If password provided, verify (or allow default standard "password123" for demo accounts)
    if (password && user.password && password !== user.password && password !== "password123") {
      return NextResponse.json(
        { error: "Invalid password credentials. Demo password is 'password123'." },
        { status: 401 }
      );
    }

    // Do not return password to client
    const { password: _, ...userSafe } = user;

    return NextResponse.json({
      success: true,
      user: userSafe,
      message: `Welcome back, ${user.name}!`,
    });
  } catch (error: unknown) {
    console.error("Login failed:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
