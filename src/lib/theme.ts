/**
 * Color theme of the screens (every role).
 *
 * - "system" follows the device (light or dark) and is the starting point for everyone;
 * - "light" and "dark" are the user's explicit choice, made from the user menu.
 *
 * The choice lives in a cookie so the server can render the right theme on the first paint (no flash, no script that
 * has to run before the page, which the nonce-based Content-Security-Policy would make awkward). The choice is the
 * same for every role (HR and administrators included); documents meant for paper (CV preview) stay light.
 */
export type Theme = "system" | "light" | "dark";

export const THEMES: readonly Theme[] = ["system", "light", "dark"];
export const THEME_COOKIE = "hrd_theme";
export const DEFAULT_THEME: Theme = "system";

const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseTheme(value: unknown): Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value) ? (value as Theme) : DEFAULT_THEME;
}

/** Set-Cookie style value written by the browser. Readable by scripts on purpose: it is a display preference only. */
export function themeCookie(theme: Theme, secure: boolean): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
