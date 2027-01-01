import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Text shown in the interface must come from the dictionary (`t.key` in `src/lib/i18n.ts`), so it exists in every language.
 * This test reads the components and pages and flags English words written directly in the markup: text between tags,
 * `placeholder`/`title`/`aria-label`/`alt` attributes, and the message given to toasts, errors and confirm dialogs.
 * It is a heuristic, not a parser: a name, an address or a technical label that is the same in every language goes in ALLOWED.
 */

const ROOT = join(__dirname, "..", "..", "src");

/** Texts that are not translated on purpose: brand names, addresses, examples of a format. */
const ALLOWED = new Set([
  "TalentForge",
  "LinkedIn",
  "GitHub",
  "Portfolio",
  "EN &bull; ES &bull; FR &bull; DE &bull; IT",
  "e.g. AWS-908124",
]);

/** Files left out of the check. */
const SKIPPED_FILES = new Set([
  // Its texts are replaced by the simplified form of the open pull request "nuovo piano"; remove this line once that one is merged.
  "components/CreatePlanModal.tsx",
]);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === "api") continue; // server code: messages go to the API clients, not to the markup
      out.push(...sourceFiles(path));
    } else if (path.endsWith(".tsx")) {
      out.push(path);
    }
  }
  return out;
}

const ATTRIBUTE = /\b(?:placeholder|title|aria-label|alt)="([^"{}]*[A-Za-z]{3,}[^"{}]*)"/g;
const TAG_TEXT = /(?<!=)>\s*([A-Z][A-Za-z][^<>{}\n]*[a-z][^<>{}\n]*)\s*<(?!\/?[A-Z][A-Za-z]*>)/g;
const LINE_TEXT = /^\s+([A-Z][a-z]+(?: [A-Za-z'&,.\-/()]+)+[.:?!]?)\s*$/;
const AFTER_ICON = /\/>\s*([A-Z][a-z][^<>{}]*)$/;
const MESSAGE_CALL = /\b(?:showToast|notify|setError|confirm|alert)\(\s*"([A-Z][^"]*[a-z][^"]*)"/g;
const TOAST_OBJECT = /message:\s*"([A-Z][^"]*[a-z][^"]*)"/g;

function looksLikeUrlOrAddress(text: string): boolean {
  return /^(https?:\/\/|[\w.-]+@[\w.-]+)/.test(text) || /^name@/.test(text);
}

export function findHardcodedText(source: string): Array<{ line: number; text: string }> {
  const found: Array<{ line: number; text: string }> = [];
  const lines = source.split("\n");
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (/^(\/\/|\*|\/\*|\{\/\*)/.test(trimmed)) return;
    const hits: string[] = [];
    for (const m of line.matchAll(ATTRIBUTE)) hits.push(m[1]);
    for (const m of line.matchAll(TAG_TEXT)) hits.push(m[1]);
    for (const m of line.matchAll(MESSAGE_CALL)) hits.push(m[1]);
    for (const m of line.matchAll(TOAST_OBJECT)) hits.push(m[1]);
    const after = AFTER_ICON.exec(line);
    if (after && !after[1].includes("className=")) hits.push(after[1]);
    const lineText = LINE_TEXT.exec(line);
    if (lineText && !/[=(]/.test(line.slice(0, lineText.index + 1)) && !line.includes("=")) hits.push(lineText[1]);
    for (const raw of hits) {
      const text = raw.trim();
      if (!text || ALLOWED.has(text) || looksLikeUrlOrAddress(text)) continue;
      found.push({ line: index + 1, text });
    }
  });
  return found;
}

describe("the interface has no text written in the components", () => {
  it("recognizes English text in markup", () => {
    expect(findHardcodedText('<button title="Close window">x</button>').map((f) => f.text)).toEqual(["Close window"]);
    expect(findHardcodedText("<p className=\"a\">Save the changes</p>").map((f) => f.text)).toEqual(["Save the changes"]);
    expect(findHardcodedText('showToast("Plan created!");').map((f) => f.text)).toEqual(["Plan created!"]);
    expect(findHardcodedText("<span>{t.save}</span>")).toEqual([]);
    expect(findHardcodedText('<a href="https://x.org">TalentForge</a>')).toEqual([]);
  });

  it("finds none in src/components, src/app and src/context", () => {
    const problems: string[] = [];
    for (const file of sourceFiles(ROOT)) {
      const name = relative(ROOT, file);
      if (SKIPPED_FILES.has(name)) continue;
      for (const { line, text } of findHardcodedText(readFileSync(file, "utf8"))) {
        problems.push(`${name}:${line}  ${text}`);
      }
    }
    expect(problems, "Move each text into src/lib/i18n.ts (all five languages) and use t.<key>").toEqual([]);
  });
});
