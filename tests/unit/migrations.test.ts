import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The migration files in drizzle/ must describe src/db/schema.ts exactly. Whoever edits the schema
// must also run `npm run db:generate` and commit the new migration; otherwise this test fails.

const root = path.resolve(__dirname, "..", "..");

describe("database migrations", () => {
  it("are in step with the schema: generate finds nothing new to write", { timeout: 60_000 }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hrd-migrations-"));
    const out = path.join(tmp, "drizzle");
    fs.cpSync(path.join(root, "drizzle"), out, { recursive: true });
    const config = path.join(tmp, "drizzle.config.json");
    fs.writeFileSync(config, JSON.stringify({ dialect: "mysql", schema: path.join(root, "src/db/schema.ts"), out: "./drizzle" }));

    const output = execFileSync(path.join(root, "node_modules", ".bin", "drizzle-kit"), ["generate", "--config", config], {
      cwd: tmp, // drizzle-kit prefixes "./" to the output folder, so it has to be relative to here
      encoding: "utf8",
    });
    expect(output).toMatch(/No schema changes/i);
    expect(fs.readdirSync(out).filter((f) => f.endsWith(".sql"))).toEqual(
      fs.readdirSync(path.join(root, "drizzle")).filter((f) => f.endsWith(".sql"))
    );
  });

  it("every journal entry has its SQL file, in order", () => {
    const journal = JSON.parse(fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8"));
    expect(journal.entries.length).toBeGreaterThan(0);
    journal.entries.forEach((e: { idx: number; tag: string; when: number }, i: number) => {
      expect(e.idx).toBe(i);
      expect(fs.existsSync(path.join(root, "drizzle", `${e.tag}.sql`))).toBe(true);
      if (i > 0) expect(e.when).toBeGreaterThan(journal.entries[i - 1].when);
    });
  });
});
