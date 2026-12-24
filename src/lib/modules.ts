/**
 * The optional modules. Both are off until an administrator switches them on in Administration > settings;
 * what was written while they were on stays in the database and comes back when they are switched on again.
 */
export const FEATURE_ONE_TO_ONE_KEY = "feature_one_to_one";
/**
 * Settings key that switches the recognitions module on ("true").
 */
export const FEATURE_RECOGNITIONS_KEY = "feature_recognitions";

/** Short names of the optional modules: 1:1 meetings and recognitions. */
export type ModuleName = "oneToOne" | "recognitions";
/**
 * The settings key of each optional module.
 */
export const MODULE_KEYS: Record<ModuleName, string> = { oneToOne: FEATURE_ONE_TO_ONE_KEY, recognitions: FEATURE_RECOGNITIONS_KEY };
/** Which modules are on. */
export type Modules = Record<ModuleName, boolean>;

/** Settings are stored as text: only the exact word "true" switches a module on. */
export function modulesFromSettings(settings: Record<string, string | undefined>): Modules {
  return { oneToOne: settings[FEATURE_ONE_TO_ONE_KEY] === "true", recognitions: settings[FEATURE_RECOGNITIONS_KEY] === "true" };
}
