// Applies the migrations in drizzle/ to the database of DATABASE_URL (or .env).
//
//   npm run db:migrate
//
// Same engine, files and `__drizzle_migrations` record as `drizzle-kit migrate`, so the two can be mixed.
// Differences: a failure prints the database error and exits with 1 (drizzle-kit only shows its spinner),
// and it needs only the production dependencies (drizzle-orm, mysql2), not drizzle-kit.
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { databaseUrl, sslOptions } from "../src/db/connection-options.mjs";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = databaseUrl();

const conn = await mysql.createConnection({ uri: url, ssl: sslOptions() });
let code = 0;
try {
  // Several copies started at once (a deployment of six instances) must not apply the same migration twice:
  // the first one gets the lock, the others wait for it and then find nothing left to do.
  const [lock] = await conn.query("SELECT GET_LOCK('hrd_migrate', 300) AS got");
  if (Number(lock[0].got) !== 1) throw new Error("Another migration has been running for more than 5 minutes: not started");
  await migrate(drizzle(conn), { migrationsFolder: path.join(root, "drizzle") });
  console.log("Migrations applied.");
} catch (err) {
  code = 1;
  const cause = err.cause ?? err; // drizzle wraps the driver error in "Failed query"
  console.error(`Migration failed: ${cause.sqlMessage ?? cause.message}`);
  console.error(`  while running: ${String(cause.sql ?? err.query ?? err.message).slice(0, 300)}`);
  if ([1451, 1452, 1217, 1218, 3730, 1824, 1825].includes(cause.errno)) {
    console.error(
      "  This is a foreign key problem. When a migration drops tables, the tables that reference another one\n" +
        "  must be dropped first (children before parents); rows that do not match a new key must be fixed first.\n" +
        "  MariaDB does not undo DDL: check which statements of the migration were applied before the error."
    );
  }
} finally {
  await conn.query("SELECT RELEASE_LOCK('hrd_migrate')").catch(() => undefined);
  await conn.end();
}
process.exit(code);
