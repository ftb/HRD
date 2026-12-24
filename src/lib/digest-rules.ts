/**
 * The email summary of the notifications. Each person chooses how the email copy reaches them:
 *   immediate  one email per notification, as soon as it is created (the default, as before);
 *   daily      one summary a day;
 *   weekly     one summary a week (Monday).
 * "No email" is the separate switch notifyEmail. Pure functions (no database), so the rules are easy to test.
 */

/** The ways the email copy of a notification can reach a person. */
export const EMAIL_MODES = ["immediate", "daily", "weekly"] as const;
/** One of EMAIL_MODES. */
export type EmailMode = (typeof EMAIL_MODES)[number];
/** The modes that send a summary: `daily` or `weekly` (immediate emails are not summaries). */
export type DigestKind = Exclude<EmailMode, "immediate">;

/** Type guard: whether `v` is one of EMAIL_MODES. */
export const isEmailMode = (v: unknown): v is EmailMode => typeof v === "string" && (EMAIL_MODES as readonly string[]).includes(v);

/** The hour of the day (0-23, in the digest time zone) from which the summaries are sent: the administration can change it. */
export const DIGEST_HOUR = { key: "digest_hour", default: 8, min: 0, max: 23 } as const;

/** Weekly summaries go out on this weekday (1 = Monday). */
export const WEEKLY_DAY = 1;

/** Time zone in which "8:00" and "Monday" are read (DIGEST_TIMEZONE, default Europe/Rome). */
export function digestTimeZone(env: Record<string, string | undefined> = process.env): string {
  const tz = env.DIGEST_TIMEZONE?.trim() || "Europe/Rome";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "Europe/Rome";
  }
}

/** A moment as read in a time zone: the day, the hour and the weekday. */
export interface ZonedParts {
  date: string; // YYYY-MM-DD in the zone
  hour: number;
  weekday: number; // 1 = Monday ... 7 = Sunday
}

/** Short English weekday names, as Intl gives them, to ISO numbers. */
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** The day (YYYY-MM-DD), the hour (0-23) and the weekday (1 = Monday ... 7 = Sunday) of `now` in `timeZone`. */
export function zonedParts(now: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
    weekday: WEEKDAYS[get("weekday")] ?? 1,
  };
}

/** The day each kind of summary was last sent, kept in the settings table (see digest.ts). */
export interface DigestRuns {
  /** Day (YYYY-MM-DD in the zone) the daily summary was last sent, or null. */
  lastDaily: string | null;
  lastWeekly: string | null;
}

/**
 * Which summaries are due now: the daily one when the hour has come and it was not sent today yet, the weekly one on
 * Monday on the same condition. A server that was down at 8:00 sends it later the same day, never a day late.
 */
export function digestsDue(now: Date, hour: number, runs: DigestRuns, timeZone: string = digestTimeZone()): DigestKind[] {
  const z = zonedParts(now, timeZone);
  if (z.hour < hour) return [];
  const due: DigestKind[] = [];
  if (runs.lastDaily !== z.date) due.push("daily");
  if (z.weekday === WEEKLY_DAY && runs.lastWeekly !== z.date) due.push("weekly");
  return due;
}

/** Notifications shown in one email; the rest is mentioned as "and N more in the app". */
export const DIGEST_MAX_ITEMS = 30;
