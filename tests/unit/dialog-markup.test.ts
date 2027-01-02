import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every dark overlay with a box on it (`fixed inset-0`) is a modal dialog, so the box must be a `DialogPanel`
 * (or carry `role="dialog"` with its own focus handling). The drawer of the side navigation has its own markup.
 */

const ROOT = join(__dirname, "..", "..", "src");
const OWN_MARKUP = new Set(["components/SidebarLayout.tsx"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

describe("modal dialogs", () => {
  it("each overlay has a dialog panel", () => {
    const problems: string[] = [];
    for (const file of files(ROOT)) {
      const name = relative(ROOT, file);
      if (OWN_MARKUP.has(name)) continue;
      const source = readFileSync(file, "utf8");
      const overlays = (source.match(/fixed inset-0/g) ?? []).length;
      if (overlays === 0) continue;
      const panels = (source.match(/<DialogPanel\b/g) ?? []).length + (source.match(/role="dialog"/g) ?? []).length;
      if (panels < overlays) problems.push(`${name}: ${overlays} overlays, ${panels} dialog panels`);
    }
    expect(problems).toEqual([]);
  });

  it("each dialog panel names itself with a heading that exists", () => {
    const problems: string[] = [];
    for (const file of files(ROOT)) {
      const source = readFileSync(file, "utf8");
      for (const m of source.matchAll(/labelledBy="([^"]+)"/g)) {
        if (!new RegExp(`\\bid="${m[1]}"`).test(source)) problems.push(`${relative(ROOT, file)}: no element with id "${m[1]}"`);
      }
    }
    expect(problems).toEqual([]);
  });
});
