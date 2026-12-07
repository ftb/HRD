import type { RoleType } from "@/types";

/**
 * Which layout a role gets.
 *
 * - Employees and managers: top navigation bar + page header (src/components/Navbar.tsx), with the dark theme.
 * - HR directors and administrators: fixed side navigation + top bar (src/components/SidebarLayout.tsx), light only.
 */
export function usesSidebarShell(role: RoleType | null | undefined): boolean {
  return role === "administrator" || role === "hr_director";
}

/** Sections of the home page reachable from the side navigation (the page reads `?tab=` to open one). */
export const SECTION_TABS = ["analytics", "competencies", "catalog", "employees", "admin"] as const;
export type SectionTab = (typeof SECTION_TABS)[number];

export function parseSectionTab(value: unknown): SectionTab | null {
  return typeof value === "string" && (SECTION_TABS as readonly string[]).includes(value) ? (value as SectionTab) : null;
}
