/**
 * OKR of a plan: objectives, each with measurable key results. Pure functions (no database): progress and checks.
 *
 * A key result runs from a start value to a target value (either may be the larger: "from 12 days to 5" is allowed);
 * its progress is how far the current value is on that way, from 0 to 100 and never outside.
 */

/**
 * Longest objective or key result title accepted, in characters.
 */
export const MAX_TITLE = 200;
/**
 * Longest objective description accepted, in characters.
 */
export const MAX_DESCRIPTION = 2000;
/**
 * Longest key result unit accepted, in characters.
 */
export const MAX_UNIT = 32;

/** Progress of a key result, as a whole percentage from 0 to 100. Start equal to target counts as 0. */
export function keyResultProgress(start: number, target: number, current: number): number {
  if (![start, target, current].every(Number.isFinite) || start === target) return 0;
  const ratio = (current - start) / (target - start);
  return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
}

/** Progress of an objective: the average of its key results (0 when it has none). */
export function objectiveProgress(keyResults: { startValue: number; targetValue: number; currentValue: number }[]): number {
  if (keyResults.length === 0) return 0;
  const sum = keyResults.reduce((n, k) => n + keyResultProgress(k.startValue, k.targetValue, k.currentValue), 0);
  return Math.round(sum / keyResults.length);
}

/**
 * What can be wrong with an objective or a key result (the `code` of a 400 answer).
 */
export type OkrProblem = "title_required" | "title_too_long" | "description_too_long" | "unit_too_long" | "value_invalid" | "start_equals_target";

/**
 * The message of each OkrProblem, as returned by the API.
 */
export const OKR_PROBLEM_MESSAGES: Record<OkrProblem, string> = {
  title_required: "A title is required",
  title_too_long: `The title is longer than ${MAX_TITLE} characters`,
  description_too_long: `The description is longer than ${MAX_DESCRIPTION} characters`,
  unit_too_long: `The unit is longer than ${MAX_UNIT} characters`,
  value_invalid: "Start, current and target values must be numbers",
  start_equals_target: "The target must be different from the start value",
};

/**
 * Checks an objective. A new one (`partial` false) needs a title; a change only checks what is sent. An empty description becomes null.
 */
export function checkObjective(input: { title?: unknown; description?: unknown }, partial = false): { problem: OkrProblem } | { title?: string; description?: string | null } {
  const out: { title?: string; description?: string | null } = {};
  if (input.title !== undefined || !partial) {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (!title) return { problem: "title_required" };
    if (title.length > MAX_TITLE) return { problem: "title_too_long" };
    out.title = title;
  }
  if (input.description !== undefined) {
    const d = typeof input.description === "string" ? input.description.trim() : "";
    if (d.length > MAX_DESCRIPTION) return { problem: "description_too_long" };
    out.description = d || null;
  }
  return out;
}

const num = (v: unknown): number | null => (typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? (Number.isFinite(Number(v)) ? Number(v) : null) : null);

/**
 * A checked key result, ready to store.
 */
export interface KeyResultValues {
  title: string;
  unit: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
}

/**
 * Checks the key result a request describes. For a new one the title and the target are required (start defaults
 * to 0 and current to the start); for a change (`existing`) what is not sent stays as it is.
 */
export function checkKeyResult(input: Record<string, unknown>, existing?: KeyResultValues): { problem: OkrProblem } | { values: KeyResultValues } {
  const title = input.title !== undefined ? (typeof input.title === "string" ? input.title.trim() : "") : existing?.title ?? "";
  if (!title) return { problem: "title_required" };
  if (title.length > MAX_TITLE) return { problem: "title_too_long" };

  const unit = input.unit !== undefined ? (typeof input.unit === "string" ? input.unit.trim() : null) : existing?.unit ?? "";
  if (unit === null) return { problem: "unit_too_long" };
  if (unit.length > MAX_UNIT) return { problem: "unit_too_long" };

  const startValue = input.startValue !== undefined ? num(input.startValue) : existing ? existing.startValue : 0;
  const targetValue = input.targetValue !== undefined ? num(input.targetValue) : existing ? existing.targetValue : null;
  if (startValue === null || targetValue === null) return { problem: "value_invalid" };
  const currentValue = input.currentValue !== undefined ? num(input.currentValue) : existing ? existing.currentValue : startValue;
  if (currentValue === null) return { problem: "value_invalid" };
  if (startValue === targetValue) return { problem: "start_equals_target" };
  return { values: { title, unit, startValue, targetValue, currentValue } };
}
