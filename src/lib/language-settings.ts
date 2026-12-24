// The language settings as stored in `system_settings` (server side); the pure rules are in languages.ts.
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { inArray } from "drizzle-orm";
import {
  DEFAULT_LANGUAGE_KEY,
  ENABLED_LANGUAGES_KEY,
  FALLBACK_LANGUAGE,
  isLanguageCode,
  parseEnabledLanguages,
  type LanguageCode,
} from "@/lib/languages";

/** The languages people can pick, and the one used when a person has not picked (or picked one no longer selectable). */
export interface LanguageSettings {
  enabled: LanguageCode[];
  defaultLanguage: LanguageCode;
}

/** The selectable languages and the default language, as the administrator set them (server side). */
export async function loadLanguageSettings(): Promise<LanguageSettings> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, [DEFAULT_LANGUAGE_KEY, ENABLED_LANGUAGES_KEY]));
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const enabled = parseEnabledLanguages(byKey.get(ENABLED_LANGUAGES_KEY));
  const stored = byKey.get(DEFAULT_LANGUAGE_KEY);
  const defaultLanguage = isLanguageCode(stored) && enabled.includes(stored) ? stored : enabled.includes(FALLBACK_LANGUAGE) ? FALLBACK_LANGUAGE : enabled[0];
  return { enabled, defaultLanguage };
}
