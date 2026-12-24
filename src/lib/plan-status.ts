/**
 * The life of a development plan: which status can follow which, and who may make the step.
 *
 *   draft ──► in_progress ◄──► under_review
 *                  │
 *                  ▼
 *              completed ──► in_progress   (HR and administrators only)
 *
 *  - draft: only to in_progress (it also starts by itself when both signatures are in)
 *  - in_progress: to completed, or to under_review (HR and administrators only)
 *  - under_review: only back to in_progress (HR and administrators only)
 *  - completed (closed): only back to in_progress, by HR and administrators only
 *  - needs_attention: no longer a status that can be chosen; a plan still in it can only go to in_progress
 *
 * "HR and administrators" means every privileged role (see isPrivilegedRole): HR Development included.
 */

/**
 * Every status a plan can have. `needs_attention` is a legacy value that can no longer be chosen.
 */
export const PLAN_STATUSES = ["draft", "in_progress", "under_review", "completed", "needs_attention"] as const;
/**
 * One of PLAN_STATUSES.
 */
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/**
 * Type guard: the value is one of PLAN_STATUSES.
 */
export function isPlanStatus(value: unknown): value is PlanStatus {
  return typeof value === "string" && (PLAN_STATUSES as readonly string[]).includes(value);
}

type Step = { to: PlanStatus; privilegedOnly: boolean };

const STEPS: Record<PlanStatus, Step[]> = {
  draft: [{ to: "in_progress", privilegedOnly: false }],
  in_progress: [
    { to: "completed", privilegedOnly: false },
    { to: "under_review", privilegedOnly: true },
  ],
  under_review: [{ to: "in_progress", privilegedOnly: true }],
  completed: [{ to: "in_progress", privilegedOnly: true }],
  needs_attention: [{ to: "in_progress", privilegedOnly: false }],
};

/**
 *  - "same": not a change
 *  - "ok": allowed
 *  - "forbidden": it is a valid step, but not for this person (HR and administrators only)
 *  - "invalid": the plan cannot go from one to the other
 */
export function statusTransition(from: string, to: string, privileged: boolean): "same" | "ok" | "forbidden" | "invalid" {
  if (from === to) return "same";
  const step = isPlanStatus(from) ? STEPS[from].find((s) => s.to === to) : undefined;
  if (!step) return "invalid";
  return step.privilegedOnly && !privileged ? "forbidden" : "ok";
}

/** The statuses the plan can be moved to by this person, in the order shown. */
export function allowedNextStatuses(from: string, privileged: boolean): PlanStatus[] {
  if (!isPlanStatus(from)) return [];
  return STEPS[from].filter((s) => privileged || !s.privilegedOnly).map((s) => s.to);
}

/**
 * Error returned for a status change the life cycle does not allow.
 */
export const INVALID_TRANSITION_MESSAGE =
  "This status change is not allowed: a draft goes to in progress, an in-progress plan to completed or under review, and under review or completed go back to in progress.";
