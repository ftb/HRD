import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { THEME_COOKIE, parseTheme, themeCookie, themeForRole, usesThemedShell } from "@/lib/theme";

describe("theme preference", () => {
  it("accepts only the three known values and starts from the device otherwise", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("system")).toBe("system");
    for (const bad of [undefined, null, "", "DARK", "midnight", 1, {}]) expect(parseTheme(bad)).toBe("system");
  });

  it("only employees and managers get the theme; HR and administrators are always light", () => {
    expect(usesThemedShell("employee")).toBe(true);
    expect(usesThemedShell("manager")).toBe(true);
    expect(usesThemedShell("hr_director")).toBe(false);
    expect(usesThemedShell("administrator")).toBe(false);
    expect(usesThemedShell(null)).toBe(false);
    expect(themeForRole("manager", "dark")).toBe("dark");
    expect(themeForRole("employee", "system")).toBe("system");
    expect(themeForRole("hr_director", "dark")).toBe("light");
    expect(themeForRole("administrator", "system")).toBe("light");
  });

  it("writes a one-year, same-site cookie, Secure only over https", () => {
    const plain = themeCookie("dark", false);
    expect(plain).toBe(`${THEME_COOKIE}=dark; Path=/; Max-Age=31536000; SameSite=Lax`);
    expect(themeCookie("light", true)).toMatch(/; Secure$/);
  });
});

describe("globals.css dark palette", () => {
  const css = readFileSync(path.join(__dirname, "../../src/app/globals.css"), "utf8");
  const block = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start)).trim();
  };

  it("defines the same dark variables for an explicit dark theme and for 'system' on a dark device", () => {
    expect(block('[data-theme="dark"]')).toBe(block('[data-theme="system"]'));
  });

  it("keeps dark inside @media screen so printing is always light", () => {
    expect(css).toMatch(/@media screen \{\s*\[data-theme="dark"\]/);
    expect(css).toMatch(/@media screen and \(prefers-color-scheme: dark\) \{\s*\[data-theme="system"\]/);
  });

  it("resets a light island (the CV preview) to the light values", () => {
    const light = block('[data-theme="light"]');
    expect(light).toContain("--color-slate-900: #111827");
    expect(light).toContain("--color-panel: #ffffff");
  });
});
