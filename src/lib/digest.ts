import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { employees, notifications, systemSettings } from "@/db/schema";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail";
import { digestMail, type QueuedRow } from "@/lib/digest-mail";
import { clampSetting } from "@/lib/notification-rules";
import { DIGEST_HOUR, digestTimeZone, digestsDue, zonedParts, type DigestKind } from "@/lib/digest-rules";

/**
 * Summaries of the notifications by email. A person who chose a daily or weekly summary gets no email when a
 * notification is created: it is marked "queued" (see deliver() in notifications.ts) and collected here.
 * The summary lists what is still unread; what the person already read in the app is left out and marked "skipped".
 * Which summaries are due is decided from the day last sent, kept in the settings table, so any instance can send it
 * and, with the lock, only one does.
 */

/** Setting that holds the day the daily summary was last sent. */
export const LAST_DAILY_KEY = "digest_last_daily";
/** Setting that holds the day the weekly summary was last sent. */
export const LAST_WEEKLY_KEY = "digest_last_weekly";
/** Name of the database lock that lets only one instance send the summaries at a time. */
const LOCK_NAME = "hrd_digest";

/** What a run of sendDigest did, with the meaning of each count in the comments. */
export interface DigestResult {
  people: number; // summaries sent
  notifications: number; // notifications they hold
  failed: number; // people whose email could not be sent (their notifications stay queued for the next time)
  skipped: number; // notifications already read, left out
}

/** A result with every count at zero. */
const empty = (): DigestResult => ({ people: 0, notifications: 0, failed: 0, skipped: 0 });

/** Sends the summary of one kind to everyone who chose it and has something unread. */
export async function sendDigest(kind: DigestKind): Promise<DigestResult> {
  const result = empty();
  const rows: QueuedRow[] = await db
    .select({
      id: notifications.id,
      employeeId: notifications.employeeId,
      kind: notifications.kind,
      planId: notifications.planId,
      params: notifications.params,
      readAt: notifications.readAt,
      name: employees.name,
      email: employees.email,
      preferredLanguage: employees.preferredLanguage,
    })
    .from(notifications)
    .innerJoin(employees, eq(employees.id, notifications.employeeId))
    .where(
      and(
        eq(notifications.emailStatus, "queued"),
        isNull(employees.deactivatedAt),
        eq(employees.notifyEmail, true),
        eq(employees.notifyEmailMode, kind)
      )
    )
    .orderBy(notifications.employeeId, desc(notifications.createdAt), desc(notifications.id));

  const readIds = rows.filter((r) => r.readAt).map((r) => r.id);
  if (readIds.length > 0) {
    await db.update(notifications).set({ emailStatus: "skipped" }).where(inArray(notifications.id, readIds));
    result.skipped = readIds.length;
  }

  const byPerson = new Map<number, QueuedRow[]>();
  for (const r of rows) {
    if (r.readAt) continue;
    byPerson.set(r.employeeId, [...(byPerson.get(r.employeeId) ?? []), r]);
  }
  for (const [employeeId, items] of byPerson) {
    try {
      await sendMail(digestMail(kind, items[0], items));
      await db.update(notifications).set({ emailStatus: "sent" }).where(inArray(notifications.id, items.map((i) => i.id)));
      result.people += 1;
      result.notifications += items.length;
    } catch (err) {
      result.failed += 1;
      logger.error("Summary email not sent (it stays queued for the next one)", err, { employeeId, kind });
    }
  }
  return result;
}

/** Queued notifications of people who no longer want a summary (switched it off, moved to immediate, left): closed. */
async function settleOrphans(): Promise<void> {
  const eligible = db
    .select({ id: employees.id })
    .from(employees)
    .where(and(isNull(employees.deactivatedAt), eq(employees.notifyEmail, true), ne(employees.notifyEmailMode, "immediate")));
  await db
    .update(notifications)
    .set({ emailStatus: "skipped" })
    .where(and(eq(notifications.emailStatus, "queued"), sql`${notifications.employeeId} NOT IN (${eligible})`));
}

/** The value of a system setting, or null when it does not exist. */
async function readSetting(key: string): Promise<string | null> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key));
  return row?.value ?? null;
}

/** Stores a system setting (creates it or updates its value); used for the "last sent" days. */
async function writeSetting(key: string, value: string): Promise<void> {
  await db
    .insert(systemSettings)
    .values({ key, value, description: "Day the summary email was last sent (internal)" })
    .onDuplicateKeyUpdate({ set: { value } });
}

/** What runDueDigests did: `skipped: "locked"` when another instance holds the lock, otherwise the result of each kind that was due. */
export interface DueResult {
  skipped?: "locked";
  ran: Partial<Record<DigestKind, DigestResult>>;
}

/** Sends the summaries that are due now. One instance at a time; safe to call often. */
export async function runDueDigests(now: Date = new Date()): Promise<DueResult> {
  const conn = await pool.getConnection();
  try {
    const [lock] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [LOCK_NAME]);
    if (Number((lock as { got: number | string }[])[0]?.got) !== 1) return { skipped: "locked", ran: {} };
    try {
      const hour = clampSetting(await readSetting(DIGEST_HOUR.key), DIGEST_HOUR);
      const zone = digestTimeZone();
      const due = digestsDue(now, hour, { lastDaily: await readSetting(LAST_DAILY_KEY), lastWeekly: await readSetting(LAST_WEEKLY_KEY) }, zone);
      const ran: DueResult["ran"] = {};
      if (due.length === 0) return { ran };
      const today = zonedParts(now, zone).date;
      for (const kind of due) {
        ran[kind] = await sendDigest(kind);
        await writeSetting(kind === "daily" ? LAST_DAILY_KEY : LAST_WEEKLY_KEY, today);
      }
      await settleOrphans();
      return { ran };
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }
}

// Checked every ten minutes, started from src/instrumentation.ts; the first check is spread out at random.
const g = globalThis as typeof globalThis & { __hrdDigest?: boolean };

/**
 * Starts the periodic check (every ten minutes, the first one after one to three minutes, chosen at random so that
 * several instances do not start together). Safe to call more than once: only the first call has an effect. Errors are logged and
 * the check is tried again at the next turn.
 */
export function startDigest(): void {
  if (g.__hrdDigest) return;
  g.__hrdDigest = true;
  const run = async () => {
    try {
      const r = await runDueDigests();
      for (const [kind, res] of Object.entries(r.ran)) {
        if (res) logger.info("Notification summary sent", { kind, people: res.people, notifications: res.notifications, failed: res.failed });
      }
    } catch (err) {
      logger.error("Notification summary run failed (it is tried again later)", err);
    }
  };
  setTimeout(() => {
    void run();
    setInterval(() => void run(), 10 * 60 * 1000).unref?.();
  }, 60 * 1000 + Math.floor(Math.random() * 2 * 60 * 1000)).unref?.();
}
