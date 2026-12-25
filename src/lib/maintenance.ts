import { logger } from "@/lib/logger";
import { pool } from "@/db";
import { LOCK_MS } from "@/lib/login-throttle";

/**
 * Housekeeping for tables that only ever grow by themselves. With thousands of people signing in every day,
 * expired sessions, used-up reset links and old failed-login counters would otherwise pile up (they are only
 * removed one person at a time when that person signs in again).
 *
 * Several app instances run this: a MariaDB advisory lock lets one at a time work, the others skip.
 * Rows are removed in small batches so no single DELETE holds locks for long.
 */

// Rows removed by one DELETE; a table is emptied of its expired rows batch after batch.
const BATCH = 5000;
// Name of the MariaDB advisory lock (GET_LOCK) that lets one instance at a time run the cleanup.
const LOCK_NAME = "hrd_maintenance";

/**
 * What one run of cleanupExpired removed: the number of rows per table, or `skipped: "locked"` (and zeros) when
 * another instance was already cleaning.
 */
export interface CleanupResult {
  skipped?: "locked";
  sessions: number;
  resetTokens: number;
  throttle: number;
  notifications: number;
  aiSummaries: number;
  webhookDeliveries: number;
}

// Runs `sqlText` (a DELETE) with `LIMIT BATCH` until a batch removes fewer rows than that; returns the rows removed.
// Several short DELETEs instead of one long one, so no lock is held for long.
async function deleteInBatches(conn: Awaited<ReturnType<typeof pool.getConnection>>, sqlText: string, params: unknown[]): Promise<number> {
  let total = 0;
  for (;;) {
    const [res] = await conn.query(`${sqlText} LIMIT ${BATCH}`, params);
    const n = (res as { affectedRows: number }).affectedRows;
    total += n;
    if (n < BATCH) return total;
  }
}

/**
 * Removes the rows that are no longer of use: expired sessions and reset links, finished login counters, notifications
 * (read ones after 90 days, any after a year), saved AI summaries and webhook deliveries older than 30 days. `now` is for the tests.
 * Takes the advisory lock without waiting: if another instance holds it, nothing is done and `skipped` is "locked".
 */
export async function cleanupExpired(now: number = Date.now()): Promise<CleanupResult> {
  const result: CleanupResult = { sessions: 0, resetTokens: 0, throttle: 0, notifications: 0, aiSummaries: 0, webhookDeliveries: 0 };
  const conn = await pool.getConnection();
  try {
    const [lock] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [LOCK_NAME]);
    if (Number((lock as { got: number | string }[])[0]?.got) !== 1) return { ...result, skipped: "locked" };
    try {
      // A session past its expiry is refused anyway; the row is just dead weight.
      result.sessions = await deleteInBatches(conn, "DELETE FROM sessions WHERE expires_at < ?", [now]);
      result.resetTokens = await deleteInBatches(conn, "DELETE FROM password_reset_tokens WHERE expires_at < ?", [now]);
      // A counter behaves as if absent once its lock ended or its window (one lock period) is over: same rule as stateAfterFailure.
      result.throttle = await deleteInBatches(
        conn,
        "DELETE FROM login_throttle WHERE (locked_until IS NOT NULL AND locked_until <= ?) OR (locked_until IS NULL AND first_attempt_at <= ?)",
        [now, now - LOCK_MS]
      );
      // Notifications: read ones after 90 days, any after a year (the list only shows the latest 30 anyway).
      result.notifications = await deleteInBatches(
        conn,
        "DELETE FROM notifications WHERE (read_at IS NOT NULL AND read_at < ?) OR created_at < ?",
        [new Date(now - 90 * 86400000), new Date(now - 365 * 86400000)]
      );
      // Saved AI summaries only avoid asking again: they do not stay longer than 30 days (they hold text about people).
      result.aiSummaries = await deleteInBatches(conn, "DELETE FROM ai_summaries WHERE created_at < ?", [new Date(now - 30 * 86400000)]);
      // The log of webhook deliveries (sent, failed or still waiting for a paused webhook) is kept for 30 days.
      result.webhookDeliveries = await deleteInBatches(conn, "DELETE FROM webhook_deliveries WHERE created_at < ?", [new Date(now - 30 * 86400000)]);
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Scheduling: hourly, started from src/instrumentation.ts. The first run is spread out at random so that
// instances started together (a rolling deploy of six) do not all hit the database in the same second.

// Flag on `globalThis` (not a module variable) so a reloaded module cannot start a second timer in the same process.
const g = globalThis as typeof globalThis & { __hrdCleanup?: boolean };

/**
 * Starts the hourly cleanup in this process (once, however often it is called); the first run comes 3 to 8 minutes
 * after the start. A failed run is logged and the next hour tries again. Called from src/instrumentation.ts.
 */
export function startCleanup(): void {
  if (g.__hrdCleanup) return;
  g.__hrdCleanup = true;

  const run = async () => {
    try {
      const r = await cleanupExpired();
      const removed = r.sessions + r.resetTokens + r.throttle + r.notifications + r.aiSummaries + r.webhookDeliveries;
      if (removed > 0) logger.info("Cleanup of expired rows", { sessions: r.sessions, resetLinks: r.resetTokens, loginCounters: r.throttle, notifications: r.notifications, aiSummaries: r.aiSummaries, webhookDeliveries: r.webhookDeliveries });
    } catch (err) {
      logger.error("Cleanup of expired rows failed (they stay until the next run)", err);
    }
  };
  const firstIn = 3 * 60 * 1000 + Math.floor(Math.random() * 5 * 60 * 1000);
  setTimeout(() => {
    void run();
    setInterval(() => void run(), 60 * 60 * 1000).unref();
  }, firstIn).unref();
}
