import { logger } from "@/lib/logger";
import { auditFromRequest } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { trainingCourses } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { readValidityChanges } from "@/lib/catalog-validity-route";
import { withValidity } from "@/lib/catalog-validity";
import { isAuthorizedAdminOrHr, requireSession, requirePrivileged } from "@/lib/auth-check";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const search = searchParams.get("search");

    let courses = await db.select().from(trainingCourses).orderBy(trainingCourses.title);

    if (category && category !== "all") {
      courses = courses.filter((c) => c.category === category);
    }

    if (search) {
      const s = search.toLowerCase();
      courses = courses.filter(
        (c) =>
          c.title.toLowerCase().includes(s) ||
          c.provider.toLowerCase().includes(s) ||
          (c.skillsCovered && c.skillsCovered.toLowerCase().includes(s))
      );
    }

    return NextResponse.json(courses.map((c) => withValidity(c)));
  } catch (error: unknown) {
    logger.error("Error fetching courses", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      provider,
      category = "Leadership",
      frameworkCategory = "formal_10",
      durationHours = 10,
      cost = 0,
      level = "Intermediate",
      description = "",
      skillsCovered = "",
      certificationOffered = true,
      url = "",
    } = body;

    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can add training courses." },
        { status: 403 }
      );
    }

    if (!title || !provider) {
      return NextResponse.json({ error: "Title and provider are required" }, { status: 400 });
    }

    const validity = await readValidityChanges(trainingCourses, null, body);
    if ("response" in validity) return validity.response;

    const newCourse = await insertReturning(trainingCourses, {
        ...validity.changes,
        title,
        provider,
        category,
        frameworkCategory,
        durationHours: Number(durationHours) || 0,
        cost: Number(cost) || 0,
        level,
        description,
        skillsCovered,
        certificationOffered: Boolean(certificationOffered),
        url,
      });

    await auditFromRequest(req, "course.create", "course", newCourse.id);

    return NextResponse.json(withValidity(newCourse), { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating course", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
