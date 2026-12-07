import type { RoleType } from "@/types";

/**
 * Color theme of the screens used by employees and managers.
 *
 * - "system" follows the device (light or dark) and is the starting point for everyone;
 * - "light" and "dark" are the user's explicit choice, made from the user menu.
 *
 * The choice lives in a cookie so the server can render the right theme on the first paint (no flash, no script that
 * has to run before the page, which the nonce-based Content-Security-Policy would make awkward). HR and administrator
 * screens never use dark: see themeForRole.
 */
export type Theme = "system" | "light" | "dark";

export const THEMES: readonly Theme[] = ["system", "light", "dark"];
export const THEME_COOKIE = "hrd_theme";
export const DEFAULT_THEME: Theme = "system";

const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseTheme(value: unknown): Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value) ? (value as Theme) : DEFAULT_THEME;
}

/** Roles whose screens follow the theme. Everyone else always gets the light one. */
export function usesThemedShell(role: RoleType | null | undefined): boolean {
  return role === "employee" || role === "manager";
}

/** Value of data-theme for a screen: the user's theme for themed roles, "light" otherwise. */
export function themeForRole(role: RoleType | null | undefined, theme: Theme): Theme {
  return usesThemedShell(role) ? theme : "light";
}

/** Set-Cookie style value written by the browser. Readable by scripts on purpose: it is a display preference only. */
export function themeCookie(theme: Theme, secure: boolean): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
