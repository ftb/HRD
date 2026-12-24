import { logger } from "@/lib/logger";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";
import { databaseUrl as readDatabaseUrl, isLocalDatabase, poolSize, sslOptions } from "./connection-options.mjs";

// MariaDB connection string, e.g. mysql://user:password@127.0.0.1:3306/app_db
// Create the database with: CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
const databaseUrl = readDatabaseUrl();

const globalForDb = globalThis as typeof globalThis & {
  __hrdMariadbPool?: mysql.Pool;
};

function createPool(): mysql.Pool {
  const ssl = sslOptions();
  if (!ssl && process.env.NODE_ENV === "production" && !isLocalDatabase(databaseUrl)) {
    logger.warn("DATABASE_SSL is off: the connection to the database is not encrypted. Set DATABASE_SSL=on (see docs).");
  }
  const created = mysql.createPool({
    uri: databaseUrl,
    // Each app instance keeps at most this many connections: instances x DB_POOL_SIZE must stay under MariaDB's max_connections.
    connectionLimit: poolSize(),
    connectTimeout: 10_000,
    enableKeepAlive: true,
    timezone: "Z",
    ssl,
  });
  // Keep every session in UTC so TIMESTAMP columns round-trip identically on any server time zone.
  created.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return created;
}

/** The MariaDB connection pool of this app instance, shared by hot reloads in development. */
export const pool = globalForDb.__hrdMariadbPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__hrdMariadbPool = pool;
}

/** The Drizzle client (all tables of schema.ts), on top of `pool`. This is what the rest of the app queries. */
export const db = drizzle(pool, { schema, mode: "default" });
