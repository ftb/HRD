import { daysLate, todayIso } from "@/lib/plan-lateness";

/**
 * When a running plan needs a reminder. Pure functions (no database), so the rules are easy to test; the scan in
 * notifications.ts applies them to every running plan.
 */

/** The reasons a notification is sent for a plan. */
export type NotificationKind =
  | "sign_requested" // the plan waits for your signature
  | "sign_waiting" // the other person has signed, yours is missing
  | "plan_started" // both signatures are in, the plan runs
  | "plan_due_soon" // the planned end date is close
  | "plan_overdue" // the planned end date has passed
  | "checkin_late"; // no check-in for too long

/** Every NotificationKind. */
export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  "sign_requested",
  "sign_waiting",
  "plan_started",
  "plan_due_soon",
  "plan_overdue",
  "checkin_late",
];

/** Defaults and limits of the two thresholds the administration can change. */
export const DUE_SOON_DAYS = { key: "notify_due_soon_days", default: 14, min: 1, max: 60 } as const;
/**
 * Settings key, default and limits of the days without a check-in after which a reminder is sent.
 */
export const CHECKIN_DAYS = { key: "notify_checkin_days", default: 30, min: 7, max: 90 } as const;

/** `value` as a whole number inside the limits of `spec`, or its default when it is not a number, not whole, or out of range. */
export function clampSetting(value: unknown, spec: { default: number; min: number; max: number }): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= spec.min && n <= spec.max ? n : spec.default;
}

/** Statuses in which a plan is running: a draft has not started, a completed plan is done. */
const NOT_RUNNING = new Set(["draft", "completed"]);

// Milliseconds in a day, for dayNumber.
const DAY_MS = 24 * 60 * 60 * 1000;
// The day of a `YYYY-MM-DD` text counted in whole days since 1970 (UTC), or null when it is not a date; any text after the date is ignored.
function dayNumber(iso: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((iso ?? "").trim());
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : Math.round(ms / DAY_MS);
}

/** The fields of a plan the reminder rules look at. */
export interface PlanForReminders {
  status: string;
  startDate?: string | null;
  targetCompletionDate?: string | null;
  /** The day the plan was created (YYYY-MM-DD): when there is no start date, the clock for check-ins starts here. */
  createdOn: string;
  /** Date of the latest check-in (YYYY-MM-DD), or null when there is none. */
  lastReviewDate?: string | null;
}

/** "plan_due_soon" when the end date is today or within `soonDays` days, "plan_overdue" when it has passed, else null. */
export function dueKind(plan: PlanForReminders, soonDays: number, today: string = todayIso()): "plan_due_soon" | "plan_overdue" | null {
  if (NOT_RUNNING.has(plan.status)) return null;
  if (daysLate(plan, today) > 0) return "plan_overdue";
  const due = dayNumber(plan.targetCompletionDate);
  const now = dayNumber(today);
  if (due === null || now === null) return null;
  return due - now <= soonDays ? "plan_due_soon" : null;
}

/**
 * A running plan whose last check-in (or, without one, its start) is `intervalDays` or more days ago is late for a check-in.
 * `round` counts the intervals that went by, so the reminder comes again after another interval and not every day.
 */
export function checkinLate(
  plan: PlanForReminders,
  intervalDays: number,
  today: string = todayIso()
): { days: number; round: number; since: string } | null {
  if (NOT_RUNNING.has(plan.status)) return null;
  // The clock starts at the later of the last check-in and the start date (a plan that starts next month is not late
  // today); a plan with neither starts counting on the day it was created.
  const known = [plan.lastReviewDate, plan.startDate]
    .map((d) => ({ d: (d ?? "").trim(), n: dayNumber(d) }))
    .filter((x): x is { d: string; n: number } => x.n !== null);
  const base = known.length > 0 ? known.reduce((x, y) => (y.n > x.n ? y : x)) : { d: plan.createdOn, n: dayNumber(plan.createdOn) };
  if (base.n === null) return null;
  const now = dayNumber(today);
  if (now === null) return null;
  const days = now - base.n;
  if (days < intervalDays) return null;
  return { days, round: Math.floor(days / intervalDays), since: base.d.slice(0, 10) };
}
