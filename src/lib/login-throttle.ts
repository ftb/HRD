import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { loginThrottle } from "@/db/schema";

/** Failed attempts allowed before the account is locked. */
export const MAX_LOGIN_ATTEMPTS = 3;
/** The lock lasts one hour from the failure that triggered it (the third one). */
export const LOCK_MS = 60 * 60 * 1000;

export interface ThrottleState {
  attempts: number;
  firstAttemptAt: number; // epoch ms of the first failure in the current streak
  lockedUntil: number | null; // epoch ms
}

export function throttleKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/** Pure rule: how many milliseconds of lock remain at `now` (0 when the account may try). */
export function lockRemainingMs(state: Pick<ThrottleState, "lockedUntil"> | undefined, now: number): number {
  if (!state || state.lockedUntil === null) return 0;
  return Math.max(0, state.lockedUntil - now);
}

/**
 * Pure rule: the state after one more failed attempt at `now`.
 * A finished lock, or a streak of failures older than one hour, starts again from zero. The third
 * failure of a streak locks the account for one hour.
 */
export function stateAfterFailure(state: ThrottleState | undefined, now: number): ThrottleState {
  const stale =
    !state ||
    (state.lockedUntil !== null && state.lockedUntil <= now) ||
    now - state.firstAttemptAt >= LOCK_MS;
  const attempts = (stale ? 0 : state!.attempts) + 1;
  const firstAttemptAt = stale ? now : state!.firstAttemptAt;
  return { attempts, firstAttemptAt, lockedUntil: attempts >= MAX_LOGIN_ATTEMPTS ? now + LOCK_MS : null };
}

// Attempts on the same account are handled one at a time inside a server process, so a burst of
// parallel guesses cannot all be checked before the third failure is recorded. (Across several server
// processes the database row still counts every failure; only the strict ordering is per process.)
const queues = new Map<string, Promise<unknown>>();

export async function serializeByAccount<T>(email: string, task: () => Promise<T>): Promise<T> {
  const key = throttleKey(email);
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  try {
    return await run;
  } finally {
    if (queues.get(key) === tail) queues.delete(key);
  }
}

/** Seconds the account stays locked, or 0 when a sign-in attempt may go ahead. */
export async function lockRemainingSeconds(email: string, now = Date.now()): Promise<number> {
  const [row] = await db.select().from(loginThrottle).where(eq(loginThrottle.key, throttleKey(email)));
  return Math.ceil(lockRemainingMs(row, now) / 1000);
}

/** Records a failed sign-in; returns whether this failure locked the account. */
export async function registerFailure(email: string, now = Date.now()): Promise<{ attempts: number; lockedNow: boolean }> {
  const key = throttleKey(email);
  // Created outside the transaction: INSERT IGNORE followed by SELECT ... FOR UPDATE inside it can deadlock.
  await db.insert(loginThrottle).ignore().values({ key, attempts: 0, firstAttemptAt: now, lockedUntil: null });
  const next = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(loginThrottle).where(eq(loginThrottle.key, key)).for("update");
    const state = stateAfterFailure(row.attempts === 0 ? undefined : row, now);
    await tx.update(loginThrottle).set(state).where(eq(loginThrottle.key, key));
    return state;
  });
  return { attempts: next.attempts, lockedNow: next.lockedUntil !== null };
}

/** Forgets the failed attempts of an email (after a successful sign-in or a password reset by HR). */
export async function clearThrottle(email: string): Promise<void> {
  await db.delete(loginThrottle).where(eq(loginThrottle.key, throttleKey(email)));
}
