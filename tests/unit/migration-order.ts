import fs from "node:fs";
import path from "node:path";

/**
 * Checks that the statements of each migration can run in the order written, with foreign key checks on:
 *  - a table is not dropped while another existing table still has a foreign key to it;
 *  - a foreign key is not added to a table that does not exist yet.
 * drizzle-kit writes DROP TABLE statements in alphabetical order, so a parent can come before its
 * children; MariaDB then refuses (error 1451) at deploy time. Returns a list of problems.
 */
type Edge = { name: string; from: string; to: string };

export function checkMigrationOrder(folder: string): string[] {
  const journal = JSON.parse(fs.readFileSync(path.join(folder, "meta", "_journal.json"), "utf8"));
  const problems: string[] = [];
  const tables = new Set<string>();
  let edges: Edge[] = [];

  for (const entry of journal.entries as { tag: string }[]) {
    const sql = fs.readFileSync(path.join(folder, `${entry.tag}.sql`), "utf8");
    const statements = sql.split("--> statement-breakpoint").map((s) => s.trim().replace(/;$/, "")).filter(Boolean);
    statements.forEach((st, i) => {
      const where = `${entry.tag}, statement ${i + 1}`;
      let m: RegExpMatchArray | null;
      if ((m = st.match(/^CREATE TABLE `([^`]+)`/))) {
        tables.add(m[1]);
      } else if ((m = st.match(/^DROP TABLE `([^`]+)`/))) {
        const t = m[1];
        for (const e of edges) {
          if (e.to === t && e.from !== t) problems.push(`${where}: DROP TABLE ${t} while ${e.from} still has foreign key ${e.name} to it (drop ${e.from} first)`);
        }
        tables.delete(t);
        edges = edges.filter((e) => e.from !== t);
      } else if ((m = st.match(/^ALTER TABLE `([^`]+)` DROP FOREIGN KEY `([^`]+)`/))) {
        edges = edges.filter((e) => !(e.from === m![1] && e.name === m![2]));
      } else if ((m = st.match(/^ALTER TABLE `([^`]+)` ADD CONSTRAINT `([^`]+)` FOREIGN KEY [\s\S]*? REFERENCES `([^`]+)`/))) {
        if (!tables.has(m[3])) problems.push(`${where}: foreign key ${m[2]} references ${m[3]}, which does not exist at that point`);
        edges.push({ name: m[2], from: m[1], to: m[3] });
      }
    });
  }
  return problems;
}
