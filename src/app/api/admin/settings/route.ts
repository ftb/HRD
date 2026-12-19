import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning, updateReturning } from "@/db/helpers";
import { systemSettings } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { isAuthorizedAdminOrHr, requireSession } from "@/lib/auth-check";
import {
  DEFAULT_LANGUAGE_KEY,
  ENABLED_LANGUAGES_KEY,
  LANGUAGE_SETTINGS_MESSAGES,
  languageSettingsProblem,
  parseEnabledLanguages,
} from "@/lib/languages";
import { CHECKIN_DAYS, DUE_SOON_DAYS } from "@/lib/notification-rules";
import { DIGEST_HOUR } from "@/lib/digest-rules";
import { AI_ENABLED_KEY } from "@/lib/ai-config";
import { FEATURE_ONE_TO_ONE_KEY, FEATURE_RECOGNITIONS_KEY } from "@/lib/modules";
import { FEATURE_POOLS_KEY, FEATURE_SUCCESSION_KEY } from "@/lib/talent-rules";



const DEFAULT_SETTINGS = [
  {
    key: "default_language",
    value: "it",
    description: "Default platform language (it, en, es, fr, de)",
  },
  {
    key: "enabled_languages",
    value: "it,en,es,fr,de",
    description: "Languages people can choose (codes separated by commas); the default language is always one of them",
  },
  {
    key: DUE_SOON_DAYS.key,
    value: String(DUE_SOON_DAYS.default),
    description: "Days before the planned end date at which a plan's people are notified",
  },
  {
    key: CHECKIN_DAYS.key,
    value: String(CHECKIN_DAYS.default),
    description: "Days without a check-in after which a running plan's people are notified (again after each further period)",
  },
  {
    key: DIGEST_HOUR.key,
    value: String(DIGEST_HOUR.default),
    description: "Hour of the day (0-23) from which the daily and weekly summary emails are sent",
  },
  {
    key: FEATURE_POOLS_KEY,
    value: "false",
    description: "Talent pools: named groups of people to develop together (true or false)",
  },
  {
    key: FEATURE_SUCCESSION_KEY,
    value: "false",
    description: "Succession planning for key roles (true or false)",
  },
  {
    key: FEATURE_ONE_TO_ONE_KEY,
    value: "false",
    description: "1:1 meetings: notes of the one-to-one meetings between a person and their manager (true or false)",
  },
  {
    key: FEATURE_RECOGNITIONS_KEY,
    value: "false",
    description: "Recognitions: thank-yous between colleagues, on the company board or restricted (true or false)",
  },
  {
    key: AI_ENABLED_KEY,
    value: "false",
    description: "AI summaries: texts of plans, 1:1 notes and paths are sent to the configured AI provider (true or false; only an administrator changes it)",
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

    // Installations that predate the choice of languages get it, with every language selectable as before.
    if (!settings.some((s) => s.key === ENABLED_LANGUAGES_KEY)) {
      const row = DEFAULT_SETTINGS.find((d) => d.key === ENABLED_LANGUAGES_KEY)!;
      await db.insert(systemSettings).values(row);
      settings = await db.select().from(systemSettings);
    }

    // Same for the notification thresholds and the switches of the optional talent features (off).
    const added: string[] = [DUE_SOON_DAYS.key, CHECKIN_DAYS.key, DIGEST_HOUR.key, FEATURE_POOLS_KEY, FEATURE_SUCCESSION_KEY, FEATURE_ONE_TO_ONE_KEY, FEATURE_RECOGNITIONS_KEY, AI_ENABLED_KEY];
    const missing = DEFAULT_SETTINGS.filter((d) => added.includes(d.key) && !settings.some((s) => s.key === d.key));
    if (missing.length > 0) {
      await db.insert(systemSettings).values(missing);
      settings = await db.select().from(systemSettings);
    }

    if (settings.some((s) => OBSOLETE_KEYS.includes(s.key))) {
      await db.delete(systemSettings).where(inArray(systemSettings.key, OBSOLETE_KEYS));
      settings = settings.filter((s) => !OBSOLETE_KEYS.includes(s.key));
    }

    // Before sign-in only the values the login screen needs are exposed.
    const PUBLIC_KEYS = ["default_language", "enabled_languages", "organization_name"];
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
      enabledLanguages: parseEnabledLanguages(settingsMap[ENABLED_LANGUAGES_KEY]),
    });
  } catch (error: unknown) {
    logger.error("Error fetching system settings", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

type SettingUpdate = { key: string; value: unknown; description?: string };

/** Stored value of a setting, to check one change against the other settings it depends on. */
async function currentValue(key: string): Promise<string | undefined> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key));
  return row?.value;
}

/**
 * One change ({ key, value }) or several that belong together ({ updates: [{ key, value }, ...] }). The languages are
 * checked as a whole against the result of the request: the default language must be one of the selectable ones, and a
 * request may change both at once.
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();

    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can update system settings." },
        { status: 403 }
      );
    }

    const many = Array.isArray(body.updates);
    const updates: SettingUpdate[] = many ? body.updates : [{ key: body.key, value: body.value, description: body.description }];
    if (updates.length === 0 || updates.length > 20 || updates.some((u) => !u || !u.key || u.value === undefined)) {
      return NextResponse.json({ error: "Setting key and value are required" }, { status: 400 });
    }

    // Languages: the stored value fills in what the request does not say.
    const sent = new Map(updates.map((u) => [u.key, String(u.value)]));
    if (sent.has(ENABLED_LANGUAGES_KEY) || sent.has(DEFAULT_LANGUAGE_KEY)) {
      const enabledRaw = sent.get(ENABLED_LANGUAGES_KEY) ?? (await currentValue(ENABLED_LANGUAGES_KEY)) ?? "it,en,es,fr,de";
      const defaultLanguage = sent.get(DEFAULT_LANGUAGE_KEY) ?? (await currentValue(DEFAULT_LANGUAGE_KEY)) ?? "it";
      const problem = languageSettingsProblem(enabledRaw, defaultLanguage);
      if (problem) {
        return NextResponse.json({ error: LANGUAGE_SETTINGS_MESSAGES[problem], code: problem }, { status: 400 });
      }
    }

    // Notification thresholds are whole numbers within a range.
    for (const spec of [DUE_SOON_DAYS, CHECKIN_DAYS, DIGEST_HOUR]) {
      const v = sent.get(spec.key);
      if (v !== undefined && !(v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= spec.min && Number(v) <= spec.max)) {
        return NextResponse.json(
          { error: `${spec.key} must be a whole number from ${spec.min} to ${spec.max}`, code: "notification_setting_invalid" },
          { status: 400 }
        );
      }
    }

    // The switches of the optional features are exactly "true" or "false".
    for (const key of [FEATURE_POOLS_KEY, FEATURE_SUCCESSION_KEY, FEATURE_ONE_TO_ONE_KEY, FEATURE_RECOGNITIONS_KEY, AI_ENABLED_KEY]) {
      const v = sent.get(key);
      if (v !== undefined && v !== "true" && v !== "false") {
        return NextResponse.json({ error: `${key} must be "true" or "false"`, code: "feature_setting_invalid" }, { status: 400 });
      }
    }

    // Sending people's texts to an outside provider is the administrator's decision, not HR's: HR may save the form
    // (the switch comes along unchanged) but not flip it.
    const aiValue = sent.get(AI_ENABLED_KEY);
    if (aiValue !== undefined && aiValue !== ((await currentValue(AI_ENABLED_KEY)) ?? "false")) {
      const auth = await requireSession(req);
      if (!("session" in auth) || auth.session.role !== "administrator") {
        return NextResponse.json({ error: "Forbidden: only an administrator switches the AI summaries on or off.", code: "ai_admin_only" }, { status: 403 });
      }
    }

    const results: unknown[] = [];
    let created = false;
    for (const u of updates) {
      const value = String(u.value);
      const [existing] = await db.select().from(systemSettings).where(eq(systemSettings.key, u.key));
      if (existing) {
        results.push(await updateReturning(systemSettings, existing.id, { value, updatedAt: new Date() }));
        await auditFromRequest(req, "setting.update", "setting", existing.id, { key: u.key, value });
      } else {
        const row = await insertReturning(systemSettings, { key: u.key, value, description: u.description || "" });
        results.push(row);
        created = true;
        await auditFromRequest(req, "setting.create", "setting", row.id, { key: u.key, value });
      }
    }
    return NextResponse.json(many ? { updated: results } : results[0], { status: !many && created ? 201 : 200 });
  } catch (error: unknown) {
    logger.error("Error updating system setting", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
