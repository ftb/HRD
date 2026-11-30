import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";
import { readSession } from "@/lib/session";

const DEFAULT_SETTINGS = [
  {
    key: "default_language",
    value: "it",
    description: "Default platform language (it, en, es, fr, de)",
  },
  {
    key: "organization_name",
    value: "TalentForge Enterprise",
    description: "Corporate organization name",
  },
  {
    key: "project_specification",
    value: "Opzione B - Piani di Sviluppo Risorse Umane (HRDP & IDP)",
    description: "Project specification: Opzione B",
  },
  {
    key: "database_engine",
    value: "MariaDB 10.11+ LTS / PostgreSQL 15+",
    description: "Database engine architecture",
  },
  {
    key: "default_plan_period",
    value: "Annual 2026",
    description: "Default planning cycle period",
  },
  {
    key: "allow_employee_self_enroll",
    value: "true",
    description: "Allow employees to attach learning catalog courses to their own plan",
  },
];

export async function GET(req: NextRequest) {
  try {
    let settings = await db.select().from(systemSettings);

    if (settings.length === 0) {
      await db.insert(systemSettings).values(DEFAULT_SETTINGS);
      settings = await db.select().from(systemSettings);
    }

    // Before sign-in only the values the login screen needs are exposed.
    const PUBLIC_KEYS = ["default_language", "organization_name"];
    if (!readSession(req)) {
      settings = settings.filter((s) => PUBLIC_KEYS.includes(s.key));
    }

    const settingsMap: Record<string, string> = {};
    settings.forEach((s) => {
      settingsMap[s.key] = s.value;
    });

    return NextResponse.json({
      settings,
      settingsMap,
      defaultLanguage: settingsMap["default_language"] || "it",
    });
  } catch (error: unknown) {
    console.error("Error fetching system settings:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { key, value } = body;

    if (!isAuthorizedAdminOrHr(req)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can update system settings." },
        { status: 403 }
      );
    }

    if (!key || value === undefined) {
      return NextResponse.json(
        { error: "Setting key and value are required" },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key));

    if (existing) {
      const [updated] = await db
        .update(systemSettings)
        .set({
          value: String(value),
          updatedAt: new Date(),
        })
        .where(eq(systemSettings.key, key))
        .returning();

      return NextResponse.json(updated);
    } else {
      const [created] = await db
        .insert(systemSettings)
        .values({
          key,
          value: String(value),
          description: body.description || "",
        })
        .returning();

      return NextResponse.json(created, { status: 201 });
    }
  } catch (error: unknown) {
    console.error("Error updating system setting:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
