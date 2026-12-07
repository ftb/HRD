import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

/** Declarations inside the block opened by `selector {` (the dark blocks have no nested braces). */
function declarations(selector: string): string[] {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block not found`).toBeGreaterThan(-1);
  const end = css.indexOf("}", start);
  return css
    .slice(start + selector.length + 2, end)
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
}

describe("dark theme CSS", () => {
  it("the explicit dark block and the follow-the-system block define the same variables", () => {
    const dark = declarations('[data-theme="dark"]');
    const system = declarations('[data-theme="system"]');
    expect(dark.length).toBeGreaterThan(10);
    expect(system).toEqual(dark);
  });

  it("the light island restores every neutral the dark blocks override", () => {
    const light = new Set(declarations('[data-theme="light"]').map((d) => d.split(":")[0]));
    const overridden = declarations('[data-theme="dark"]')
      .map((d) => d.split(":")[0])
      .filter((name) => /^--color-(slate-\d+|canvas|panel)$/.test(name));
    for (const name of overridden) expect(light.has(name), `${name} missing in the light island`).toBe(true);
  });

  it("dark is applied on screen only, never when printing", () => {
    expect(css).toMatch(/@media screen \{\s*\[data-theme="dark"\]/);
    expect(css).toMatch(/@media screen and \(prefers-color-scheme: dark\) \{\s*\[data-theme="system"\]/);
  });
});
