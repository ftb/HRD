/**
 * The optional modules. Both are off until an administrator (or HR) switches them on in Administration > settings;
 * what was written while they were on stays in the database and comes back when they are switched on again.
 */
export const FEATURE_ONE_TO_ONE_KEY = "feature_one_to_one";
export const FEATURE_RECOGNITIONS_KEY = "feature_recognitions";

export type ModuleName = "oneToOne" | "recognitions";
export const MODULE_KEYS: Record<ModuleName, string> = { oneToOne: FEATURE_ONE_TO_ONE_KEY, recognitions: FEATURE_RECOGNITIONS_KEY };
export type Modules = Record<ModuleName, boolean>;

/** Settings are stored as text: only the exact word "true" switches a module on. */
export function modulesFromSettings(settings: Record<string, string | undefined>): Modules {
  return { oneToOne: settings[FEATURE_ONE_TO_ONE_KEY] === "true", recognitions: settings[FEATURE_RECOGNITIONS_KEY] === "true" };
}
