import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkMigrationOrder } from "./migration-order";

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

  it("never drop a table before the tables that reference it, nor add a key to a missing table", () => {
    expect(checkMigrationOrder(path.join(root, "drizzle"))).toEqual([]);
  });

  it("(the check itself) catches a parent dropped before its children", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hrd-order-"));
    fs.mkdirSync(path.join(tmp, "meta"));
    const write = (tag: string, sql: string) => fs.writeFileSync(path.join(tmp, `${tag}.sql`), sql);
    write("0000_a", [
      "CREATE TABLE `parent` (`id` int)",
      "CREATE TABLE `child` (`id` int, `pid` int)",
      "ALTER TABLE `child` ADD CONSTRAINT `child_pid_fk` FOREIGN KEY (`pid`) REFERENCES `parent`(`id`) ON DELETE cascade",
    ].join(";--> statement-breakpoint\n"));
    write("0001_bad", "DROP TABLE `parent`;--> statement-breakpoint\nDROP TABLE `child`;");
    fs.writeFileSync(
      path.join(tmp, "meta", "_journal.json"),
      JSON.stringify({ entries: [{ idx: 0, tag: "0000_a" }, { idx: 1, tag: "0001_bad" }] })
    );
    expect(checkMigrationOrder(tmp)).toEqual([expect.stringContaining("DROP TABLE parent while child still has foreign key child_pid_fk")]);

    write("0001_bad", "DROP TABLE `child`;--> statement-breakpoint\nDROP TABLE `parent`;");
    expect(checkMigrationOrder(tmp)).toEqual([]);

    write("0001_bad", "ALTER TABLE `child` ADD CONSTRAINT `x_fk` FOREIGN KEY (`pid`) REFERENCES `ghost`(`id`)");
    expect(checkMigrationOrder(tmp)).toEqual([expect.stringContaining("references ghost, which does not exist")]);
  });
});
