import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning, updateReturning } from "@/db/helpers";
import { systemSettings } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { isAuthorizedAdminOrHr, requireSession } from "@/lib/auth-check";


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
    key: "default_plan_period",
    value: "Annual 2026",
    description: "Default planning cycle period",
  },
];

/** Informational rows that older installations still have: nothing reads them, so they are deleted when found. */
const OBSOLETE_KEYS = ["project_specification", "database_engine", "allow_employee_self_enroll"];

export async function GET(req: NextRequest) {
  try {
    let settings = await db.select().from(systemSettings);

    if (settings.length === 0) {
      await db.insert(systemSettings).values(DEFAULT_SETTINGS);
      settings = await db.select().from(systemSettings);
    }

    if (settings.some((s) => OBSOLETE_KEYS.includes(s.key))) {
      await db.delete(systemSettings).where(inArray(systemSettings.key, OBSOLETE_KEYS));
      settings = settings.filter((s) => !OBSOLETE_KEYS.includes(s.key));
    }

    // Before sign-in only the values the login screen needs are exposed.
    const PUBLIC_KEYS = ["default_language", "organization_name"];
    if (!("session" in (await requireSession(req)))) {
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
    logger.error("Error fetching system settings", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { key, value } = body;

    if (!(await isAuthorizedAdminOrHr(req))) {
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
      const updated = await updateReturning(systemSettings, existing.id, {
        value: String(value),
        updatedAt: new Date(),
      });

      await auditFromRequest(req, "setting.update", "setting", existing.id, { key, value: String(value) });
      return NextResponse.json(updated);
    } else {
      const created = await insertReturning(systemSettings, {
          key,
          value: String(value),
          description: body.description || "",
        });

      await auditFromRequest(req, "setting.create", "setting", created.id, { key, value: String(value) });
      return NextResponse.json(created, { status: 201 });
    }
  } catch (error: unknown) {
    logger.error("Error updating system setting", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
