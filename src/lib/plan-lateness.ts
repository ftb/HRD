// Plans that are late against their planned end date (the "targetCompletionDate" of the plan).

const DAY_MS = 24 * 60 * 60 * 1000;

/** Statuses of a plan that is not yet started (draft) or already finished (completed): they are never late. */
const NEVER_LATE = new Set(["draft", "completed"]);

/** Today as YYYY-MM-DD (UTC), the format the planned end date is stored in. */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : Math.round(ms / DAY_MS);
}

/**
 * Whole days a plan is late: 0 when it is not late. A plan is late when it is running (not a draft, not completed),
 * has a planned end date, and that date is before today (the planned day itself is still on time).
 * A missing or unreadable date never makes a plan late.
 */
export function daysLate(
  plan: { status: string; targetCompletionDate?: string | null },
  today: string = todayIso()
): number {
  if (NEVER_LATE.has(plan.status) || !plan.targetCompletionDate) return 0;
  const due = dayNumber(plan.targetCompletionDate);
  const now = dayNumber(today);
  if (due === null || now === null) return 0;
  return Math.max(0, now - due);
}

/**
 * Whether the plan is late (see daysLate).
 */
export const isPlanLate = (
  plan: { status: string; targetCompletionDate?: string | null },
  today?: string
): boolean => daysLate(plan, today) > 0;
