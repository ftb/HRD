import type { RoleType } from "@/types";
import { isCatalogEditorRole, isPrivilegedRole } from "@/lib/roles";

/**
 * Which layout a role gets.
 *
 * - Employees and managers: top navigation bar + page header (src/components/Navbar.tsx), with the dark theme.
 * - HR directors and administrators: fixed side navigation + top bar (src/components/SidebarLayout.tsx), light only.
 */
export function usesSidebarShell(role: RoleType | null | undefined): boolean {
  return isPrivilegedRole(role);
}

/** Sections of the home page reachable from the side navigation (HR does not get "admin"; see canOpenSection) (the page reads `?tab=` to open one). */
export const SECTION_TABS = ["analytics", "talent", "competencies", "catalog", "employees", "admin"] as const;
/**
 * One of SECTION_TABS.
 */
export type SectionTab = (typeof SECTION_TABS)[number];

/**
 * The section named by a `?tab=` value, or null when it is not one of SECTION_TABS ("plans" is the default view and is not in the list).
 */
export function parseSectionTab(value: unknown): SectionTab | null {
  return typeof value === "string" && (SECTION_TABS as readonly string[]).includes(value) ? (value as SectionTab) : null;
}

/**
 * Whether a role may have a section on screen. Administrators have all of them; HR all but "admin" (Administration is
 * for administrators only); a manager only has "talent" (the 9-box and retention risk of their team); anyone else
 * only the plans.
 */
export function canOpenSection(role: RoleType | null | undefined, tab: string): boolean {
  if (tab === "plans") return true;
  if (tab === "admin") return isCatalogEditorRole(role);
  if (usesSidebarShell(role)) return true;
  return role === "manager" && tab === "talent";
}

/**
 * Puts the "admin" entry last in a list of side-navigation entries, keeping the order of all the others. Administration
 * is the last entry whichever pages sit beside the home-page sections (1:1 meetings, recognitions, and any added later).
 */
export function adminLast<T extends { id: string }>(items: readonly T[]): T[] {
  return [...items.filter((i) => i.id !== "admin"), ...items.filter((i) => i.id === "admin")];
}
