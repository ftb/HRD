// One-off: tells drizzle that the first migration (0000_baseline) is already applied, for a database whose
// tables were created earlier with `drizzle-kit push`. Nothing in the tables is changed or read.
//
//   npm run db:baseline          (DATABASE_URL, or .env, selects the database)
//
// It refuses to do anything unless every table and column of the baseline exists, and if the database
// is already managed by `db:migrate`.
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { databaseUrl, sslOptions } from "../src/db/connection-options.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, "drizzle");
const url = databaseUrl();

const journal = JSON.parse(fs.readFileSync(path.join(folder, "meta", "_journal.json"), "utf8"));
const first = journal.entries[0];
if (!first) throw new Error("drizzle/meta/_journal.json has no migrations");
const sqlText = fs.readFileSync(path.join(folder, `${first.tag}.sql`), "utf8");
const hash = crypto.createHash("sha256").update(sqlText).digest("hex"); // same as drizzle's migrator
const snapshot = JSON.parse(fs.readFileSync(path.join(folder, "meta", `${first.tag.split("_")[0]}_snapshot.json`), "utf8"));

const conn = await mysql.createConnection({ uri: url, ssl: sslOptions() });
try {
  const [[{ db }]] = await conn.query("SELECT DATABASE() AS db");
  if (!db) throw new Error("DATABASE_URL does not name a database");

  const [managed] = await conn.query(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = '__drizzle_migrations'",
    [db]
  );
  if (managed[0].n > 0) {
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM `__drizzle_migrations`");
    if (n > 0) {
      console.error(`"${db}" is already managed by migrate (${n} migration(s) recorded). Nothing to do: run npm run db:migrate.`);
      process.exit(1);
    }
  }

  const [cols] = await conn.query("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?", [db]);
  const have = new Map();
  for (const c of cols) {
    if (!have.has(c.TABLE_NAME)) have.set(c.TABLE_NAME, new Set());
    have.get(c.TABLE_NAME).add(c.COLUMN_NAME);
  }
  const missing = [];
  for (const [table, def] of Object.entries(snapshot.tables)) {
    if (!have.has(table)) {
      missing.push(`table ${table}`);
      continue;
    }
    for (const col of Object.keys(def.columns)) if (!have.get(table).has(col)) missing.push(`column ${table}.${col}`);
  }
  if (missing.length) {
    console.error(`"${db}" is not at the baseline schema. Missing:\n  - ${missing.join("\n  - ")}`);
    console.error("Create the missing tables/columns with the matching statements from drizzle/0000_baseline.sql (see docs/tecnica/database.md), then run this again.");
    process.exit(1);
  }

  await conn.query("CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)");
  await conn.query("INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)", [hash, first.when]);
  console.log(`"${db}": ${first.tag} recorded as applied. From now on use npm run db:generate and npm run db:migrate.`);
} finally {
  await conn.end();
}
