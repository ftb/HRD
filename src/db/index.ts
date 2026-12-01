import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

// MariaDB connection string, e.g. mysql://user:password@127.0.0.1:3306/app_db
// Create the database with: CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
const databaseUrl = process.env.DATABASE_URL || "mysql://root:root@127.0.0.1:3306/app_db";

const globalForDb = globalThis as typeof globalThis & {
  __hrdMariadbPool?: mysql.Pool;
};

function createPool(): mysql.Pool {
  const created = mysql.createPool({ uri: databaseUrl, connectionLimit: 10, timezone: "Z" });
  // Keep every session in UTC so TIMESTAMP columns round-trip identically on any server time zone.
  created.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return created;
}

export const pool = globalForDb.__hrdMariadbPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__hrdMariadbPool = pool;
}

export const db = drizzle(pool, { schema, mode: "default" });
