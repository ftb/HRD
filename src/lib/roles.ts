/**
 * The roles of the app, in one place (no server code here: the browser uses it too).
 *
 * - administrator: everything, including the Administration section and who has which role.
 * - hr_development: everything HR can do, plus the catalogs of the Administration section (career blueprints,
 *   target roles and benchmarks, competency matrix, departments and budgets, course catalog). Not the settings,
 *   the sign-in status or the activity log: those stay with the administrator.
 * - hr: people, plans, talent, analytics, directory.
 * - manager, employee.
 */
export const ROLES = ["administrator", "hr_development", "hr", "manager", "employee"] as const;
/**
 * One of ROLES.
 */
export type Role = (typeof ROLES)[number];

/**
 * Type guard: the value is one of ROLES.
 */
export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Administrators and HR, HR Development included: the people who see everybody and have the HR sections. */
export function isPrivilegedRole(role: string | undefined | null): boolean {
  return role === "administrator" || role === "hr" || role === "hr_development";
}

/** Who edits the catalogs of the Administration section: administrators and HR Development. */
export function isCatalogEditorRole(role: string | undefined | null): boolean {
  return role === "administrator" || role === "hr_development";
}
