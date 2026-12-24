import { logger } from "@/lib/logger";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { asc, inArray, lt } from "drizzle-orm";
import { db, pool } from "@/db";
import { auditLog } from "@/db/schema";
import { recordAudit } from "@/lib/audit";

/**
 * Retention of the audit log: entries older than AUDIT_RETENTION_MONTHS (default 3) are written to
 * compressed JSON Lines files in AUDIT_ARCHIVE_DIR and only then removed from the table.
 *
 * Safety rules:
 *  - a batch is deleted only after its file has been written, renamed into place and read back with
 *    the right number of lines;
 *  - file names come from the ids they hold, so a run interrupted between "file written" and "rows
 *    deleted" rewrites the same file with the same content on the next run (no duplicates);
 *  - a MariaDB advisory lock keeps two instances of the app from archiving at the same time;
 *  - the archive holds personal data (names, actions): the folder is created readable by the app user only.
 */

/**
 * Months kept in the table when AUDIT_RETENTION_MONTHS is not set (or not valid).
 */
export const DEFAULT_RETENTION_MONTHS = 3;
const BATCH_SIZE = 2000;
const LOCK_NAME = "hrd_audit_archive";

/** Months to keep in the table. 0 turns the archiving off. Anything that is not a whole number >= 0 falls back to the default. */
export function retentionMonths(env: Record<string, string | undefined> = process.env): number {
  const raw = env.AUDIT_RETENTION_MONTHS?.trim();
  if (!raw) return DEFAULT_RETENTION_MONTHS;
  return /^\d{1,3}$/.test(raw) ? parseInt(raw, 10) : DEFAULT_RETENTION_MONTHS;
}

/** Folder of the archive files: AUDIT_ARCHIVE_DIR, or `audit-archive` under the working directory. Resolved to an absolute path. */
export function archiveDir(env: Record<string, string | undefined> = process.env): string {
  return path.resolve(/* turbopackIgnore: true */ env.AUDIT_ARCHIVE_DIR?.trim() || "audit-archive");
}

/** `now` minus whole calendar months, in UTC; 31 May minus 3 months is 29 February / 28 February, not 3 March. */
export function cutoffDate(now: Date, months: number): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() - months;
  const target = new Date(Date.UTC(y, m, 1, now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), now.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return target;
}

/** Overrides for one archiving run; every field defaults to the environment (used by the tests). */
export interface ArchiveOptions {
  /** The moment the cutoff is counted from (default: now). */
  now?: Date;
  /** Months to keep (default: retentionMonths()). */
  months?: number;
  /** Archive folder (default: archiveDir()). */
  dir?: string;
  /** Entries per archive file and per delete (default 2000). */
  batchSize?: number;
}

/** What an archiving run did. */
export interface ArchiveResult {
  /** Why nothing was done: archiving is off (0 months), or another instance holds the lock. */
  skipped?: "disabled" | "locked";
  /** Entries written to files and removed from the table. */
  archived: number;
  /** Paths of the files written, oldest batch first. */
  files: string[];
  /** Entries older than this were archived; null when the run was skipped as disabled. */
  cutoff: Date | null;
}

// The date part (YYYY-MM-DD, UTC) of a moment, for the archive file names.
const day = (d: Date) => d.toISOString().slice(0, 10);

// The `details` column holds JSON text; keep it as an object in the archive, or as the raw text when it is not valid JSON.
function parseDetails(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// One row of the audit_log table.
type Row = typeof auditLog.$inferSelect;

/** Writes one batch to disk atomically and checks it by reading it back. Returns the file path. */
function writeBatch(dir: string, rows: Row[]): string {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const stamps = rows.map((r) => r.createdAt.getTime());
  const name = `audit_${day(new Date(Math.min(...stamps)))}_${day(new Date(Math.max(...stamps)))}_id${first.id}-${last.id}.jsonl.gz`;
  const target = path.join(dir, name);

  const lines = rows.map((r) =>
    JSON.stringify({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actorId: r.actorId,
      actorName: r.actorName,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      details: parseDetails(r.details),
    })
  );
  const data = zlib.gzipSync(lines.join("\n") + "\n");

  const tmp = `${target}.tmp`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd); // on disk before the rows are deleted
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, target);

  const back = zlib.gunzipSync(fs.readFileSync(target)).toString("utf8").split("\n").filter(Boolean);
  if (back.length !== rows.length || JSON.parse(back[back.length - 1]).id !== last.id) {
    throw new Error(`Archive check failed for ${name}: expected ${rows.length} entries, read ${back.length}`);
  }
  return target;
}

/** Archives and removes the audit entries older than the retention period. Safe to call at any time and from several instances. */
export async function archiveOldAudit(options: ArchiveOptions = {}): Promise<ArchiveResult> {
  const months = options.months ?? retentionMonths();
  if (months <= 0) return { skipped: "disabled", archived: 0, files: [], cutoff: null };

  const cutoff = cutoffDate(options.now ?? new Date(), months);
  const dir = options.dir ?? archiveDir();
  const batchSize = options.batchSize ?? BATCH_SIZE;

  // The lock belongs to a connection, so hold one connection for the whole run.
  const conn = await pool.getConnection();
  const result: ArchiveResult = { archived: 0, files: [], cutoff };
  try {
    const [lockRows] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [LOCK_NAME]);
    if (!(lockRows as { got: number | string }[])[0] || Number((lockRows as { got: number | string }[])[0].got) !== 1) {
      return { ...result, skipped: "locked" };
    }
    try {
      for (;;) {
        const rows = await db
          .select()
          .from(auditLog)
          .where(lt(auditLog.createdAt, cutoff))
          .orderBy(asc(auditLog.id))
          .limit(batchSize);
        if (rows.length === 0) break;

        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        result.files.push(writeBatch(dir, rows));
        await db.delete(auditLog).where(inArray(auditLog.id, rows.map((r) => r.id)));
        result.archived += rows.length;
        if (rows.length < batchSize) break;
      }
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }

  // Leave a trace of the run itself in the table (it is recent, so it stays).
  if (result.archived > 0) {
    await recordAudit(null, "audit.archive", "audit_log", null, {
      archived: result.archived,
      olderThan: cutoff.toISOString(),
      files: result.files.map((f) => path.basename(f)),
    });
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Scheduling: the app has no cron of its own, so the server runs the archiving by itself once a day.

const FIRST_RUN_DELAY_MS = 2 * 60 * 1000;
const EVERY_MS = 24 * 60 * 60 * 1000;

const g = globalThis as typeof globalThis & { __hrdAuditArchiver?: boolean };

/**
 * Starts the daily archiving: the first run 2 minutes after the server starts, then every 24 hours.
 * Called once from src/instrumentation.ts; does nothing when archiving is off (0 months) or when it already started in this process.
 * A failed run is logged and the entries stay in the table for the next one.
 */
export function startAuditArchiver(): void {
  if (g.__hrdAuditArchiver) return; // dev hot reload must not stack timers
  g.__hrdAuditArchiver = true;
  if (retentionMonths() <= 0) return;

  const run = async () => {
    try {
      const r = await archiveOldAudit();
      if (r.archived > 0) logger.info("Audit log archived", { archived: r.archived, dir: archiveDir() });
    } catch (err) {
      logger.error("Audit log archiving failed (entries stay in the table)", err);
    }
  };
  setTimeout(() => {
    void run();
    setInterval(() => void run(), EVERY_MS).unref();
  }, FIRST_RUN_DELAY_MS).unref();
}
