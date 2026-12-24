// Connection settings shared by the app (src/db/index.ts) and the scripts in scripts/ (plain Node, no build).
import fs from "node:fs";

/** The connection string used in development when DATABASE_URL is not set. */
export const DEFAULT_DATABASE_URL = "mysql://root:root@127.0.0.1:3306/app_db";

/** DATABASE_URL, or the development default. */
export function databaseUrl(env = process.env) {
  return env.DATABASE_URL || DEFAULT_DATABASE_URL;
}

/**
 * TLS towards MariaDB, from DATABASE_SSL:
 *   off (default)  plain connection (fine on localhost or a private network you trust);
 *   on             encrypted, and the server certificate is checked (system CAs, or DATABASE_SSL_CA_FILE for a private CA);
 *   no-verify      encrypted but the certificate is not checked: protects against listening, not against impersonation.
 */
export function sslOptions(env = process.env) {
  const mode = (env.DATABASE_SSL ?? "off").trim().toLowerCase();
  if (mode === "off" || mode === "" || mode === "false" || mode === "0") return undefined;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  if (mode === "on" || mode === "true" || mode === "1") {
    const caFile = env.DATABASE_SSL_CA_FILE?.trim();
    return caFile ? { rejectUnauthorized: true, ca: fs.readFileSync(caFile, "utf8") } : { rejectUnauthorized: true };
  }
  throw new Error(`DATABASE_SSL must be off, on or no-verify (got "${env.DATABASE_SSL}")`);
}

/** Connections each app instance keeps at most (DB_POOL_SIZE, 1-100, default 10). Total = instances x this. */
export function poolSize(env = process.env) {
  const raw = (env.DB_POOL_SIZE ?? "").trim();
  const n = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  return n >= 1 && n <= 100 ? n : 10;
}

/** True for a database on this machine, where a missing TLS setting is not worth a warning. */
export function isLocalDatabase(url) {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}
