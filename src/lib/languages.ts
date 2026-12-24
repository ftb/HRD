// The languages of the site, and which of them the administrator has made selectable.

/** The interface languages, in the order they are listed. */
export const LANGUAGE_CODES = ["en", "es", "fr", "de", "it"] as const;
/** One of LANGUAGE_CODES. */
export type LanguageCode = (typeof LANGUAGE_CODES)[number];

/** Names as shown to people (each language in its own language) and the flag of the selectors. */
export const LANGUAGE_INFO: Record<LanguageCode, { label: string; flag: string; english: string; region: string }> = {
  en: { label: "English", flag: "🇺🇸", english: "English", region: "International / US" },
  es: { label: "Español", flag: "🇪🇸", english: "Spanish", region: "España / Latinoamérica" },
  fr: { label: "Français", flag: "🇫🇷", english: "French", region: "France / Francophonie" },
  de: { label: "Deutsch", flag: "🇩🇪", english: "German", region: "Deutschland / DACH" },
  it: { label: "Italiano", flag: "🇮🇹", english: "Italian", region: "Italia" },
};

/** Setting that holds the selectable languages: their codes separated by commas, e.g. "it,en". */
export const ENABLED_LANGUAGES_KEY = "enabled_languages";
/** Setting that holds the default language of the site (one language code). */
export const DEFAULT_LANGUAGE_KEY = "default_language";
/** The default language when none is set or the stored one is no longer selectable (used if it is selectable). */
export const FALLBACK_LANGUAGE: LanguageCode = "it";

/** True when `value` is a supported language code (a type guard). */
export const isLanguageCode = (value: unknown): value is LanguageCode =>
  typeof value === "string" && (LANGUAGE_CODES as readonly string[]).includes(value);

/**
 * The selectable languages from the stored value, in the order of LANGUAGE_CODES. A missing value means all of them
 * (installations that never chose); unknown codes are ignored; a value with no valid code also means all of them.
 */
export function parseEnabledLanguages(raw: string | null | undefined): LanguageCode[] {
  if (raw === null || raw === undefined) return [...LANGUAGE_CODES];
  const wanted = new Set(raw.split(",").map((c) => c.trim().toLowerCase()));
  const list = LANGUAGE_CODES.filter((c) => wanted.has(c));
  return list.length > 0 ? list : [...LANGUAGE_CODES];
}

/** The text to store for the selectable languages: their codes in the order of LANGUAGE_CODES, separated by commas; unknown codes are dropped. */
export const serializeEnabledLanguages = (codes: readonly LanguageCode[]): string =>
  LANGUAGE_CODES.filter((c) => codes.includes(c)).join(",");

/**
 * The language a person sees: their own choice when it is selectable, otherwise the language of the site.
 * The language of the site is always selectable (see `languageSettingsProblem`).
 */
export function effectiveLanguage(
  preferred: string | null | undefined,
  enabled: readonly LanguageCode[],
  defaultLanguage: LanguageCode
): LanguageCode {
  return isLanguageCode(preferred) && enabled.includes(preferred) ? preferred : defaultLanguage;
}

/** What can be wrong with the language settings; the value is also the `code` of the 400 answer. */
export type LanguageSettingsProblem = "enabled_empty" | "enabled_invalid" | "default_invalid" | "default_not_enabled";

/**
 * Checks the two settings together: at least one language, only known codes, and the default language of the site is
 * one of the selectable ones. `enabledRaw` is the stored/sent text of the setting.
 */
export function languageSettingsProblem(enabledRaw: string, defaultLanguage: unknown): LanguageSettingsProblem | null {
  const codes = enabledRaw
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c !== "");
  if (codes.length === 0) return "enabled_empty";
  if (!codes.every(isLanguageCode)) return "enabled_invalid";
  if (!isLanguageCode(defaultLanguage)) return "default_invalid";
  if (!codes.includes(defaultLanguage)) return "default_not_enabled";
  return null;
}

/** The English message of each LanguageSettingsProblem. */
export const LANGUAGE_SETTINGS_MESSAGES: Record<LanguageSettingsProblem, string> = {
  enabled_empty: "At least one language must be selectable.",
  enabled_invalid: "Unknown language code (use en, es, fr, de, it).",
  default_invalid: "The default language must be one of en, es, fr, de, it.",
  default_not_enabled: "The default language must be one of the selectable languages.",
};
