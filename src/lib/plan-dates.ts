// Start and planned end date of a development plan: both are calendar days written YYYY-MM-DD.

/** A real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * What can be wrong with the start and planned end dates of a plan.
 */
export type PlanDatesProblem = "end_required" | "end_invalid" | "start_invalid" | "end_before_start";

/**
 * Checks the dates of a plan. The planned end date is required; the start date, when there is one, must be a valid
 * day and not after the end date. Returns the first problem, or null when the dates are fine.
 */
export function planDatesProblem(startDate: unknown, targetCompletionDate: unknown): PlanDatesProblem | null {
  if (targetCompletionDate === undefined || targetCompletionDate === null || targetCompletionDate === "") return "end_required";
  if (!isIsoDate(targetCompletionDate)) return "end_invalid";
  if (startDate !== undefined && startDate !== null && startDate !== "") {
    if (!isIsoDate(startDate)) return "start_invalid";
    if (startDate > targetCompletionDate) return "end_before_start";
  }
  return null;
}

/**
 * The message of each PlanDatesProblem, as returned by the API.
 */
export const PLAN_DATES_MESSAGES: Record<PlanDatesProblem, string> = {
  end_required: "The planned end date is required.",
  end_invalid: "The planned end date must be a valid date (YYYY-MM-DD).",
  start_invalid: "The start date must be a valid date (YYYY-MM-DD).",
  end_before_start: "The planned end date cannot be before the start date.",
};

/**
 * `YYYY-MM-DD` of `start` plus `months` months, clamped to the last day of the month (31 Aug + 6 months = 28 Feb),
 * for the "6 months" / "12 months" shortcuts of the new-plan form. Calendar arithmetic in UTC, so the time zone of the
 * browser never moves the day.
 */
export function addMonths(start: string, months: number): string {
  const [y, m, d] = start.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
