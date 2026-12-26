import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { loginThrottle } from "@/db/schema";

/**
 * Throttling of repeated events per key, stored in the login_throttle table so every app instance counts together:
 * failed sign-ins per account and per IP address, password-recovery requests, and SCIM requests with a wrong token.
 * A key is the hash of a scope and a value (scopedKey), so nothing readable is stored. The pure rules (lockRemainingMs,
 * stateAfterFailure) are separate from the database functions to be tested alone.
 */

/** Failed attempts allowed before the account is locked. */
export const MAX_LOGIN_ATTEMPTS = 3;
/** The lock lasts one hour from the failure that triggered it (the third one). */
export const LOCK_MS = 60 * 60 * 1000;

/** How many events a counter tolerates, and how long it then stays locked (also the window for slow streaks). */
export interface Policy {
  max: number;
  lockMs: number;
}

/** Sign-in on one account: 3 failures, then one hour. */
export const ACCOUNT_POLICY: Policy = { max: MAX_LOGIN_ATTEMPTS, lockMs: LOCK_MS };

/**
 * Sign-in from one IP address: failures across all accounts. Looser than the account limit because
 * offices share an address; override with LOGIN_IP_MAX_ATTEMPTS.
 */
export function ipPolicy(): Policy {
  const configured = Number(process.env.LOGIN_IP_MAX_ATTEMPTS);
  return { max: Number.isInteger(configured) && configured >= 3 ? configured : 20, lockMs: LOCK_MS };
}

/** Password-recovery emails: 3 requests per address and 10 per IP address per hour. */
export const FORGOT_EMAIL_POLICY: Policy = { max: 3, lockMs: LOCK_MS };
/** The same limit counted per IP address (10 requests per hour). */
export const FORGOT_IP_POLICY: Policy = { max: 10, lockMs: LOCK_MS };

/** SCIM requests with a wrong token, per IP address: 10 per hour. */
export const SCIM_IP_POLICY: Policy = { max: 10, lockMs: LOCK_MS };

/** Public API requests with an unknown, revoked or expired key, per IP address: 10 per hour. */
export const API_IP_POLICY: Policy = { max: 10, lockMs: LOCK_MS };
/** Wrong calendar links from one IP address (the feed is opened by calendar apps without a session): 20 per hour. */
export const CAL_IP_POLICY: Policy = { max: 20, lockMs: LOCK_MS };

/** Counters live in one table; the scope keeps an email typed by an attacker from colliding with another kind of key. */
export type Scope = "account" | "ip" | "forgot-email" | "forgot-ip" | "scim-ip" | "api-ip" | "api-key" | "cal-ip";

/** The table key of a counter: SHA-256 of the scope and the trimmed, lowercased value, so equal values of different scopes never collide. */
export function scopedKey(scope: Scope, value: string): string {
  return createHash("sha256").update(`${scope}\0${value.trim().toLowerCase()}`).digest("hex");
}

/** The counter of one key, as stored. */
export interface ThrottleState {
  attempts: number;
  firstAttemptAt: number; // epoch ms of the first failure in the current streak
  lockedUntil: number | null; // epoch ms
}

/** Table key of the sign-in counter of an account (its email). */
export function throttleKey(email: string): string {
  return scopedKey("account", email);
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
export function stateAfterFailure(
  state: ThrottleState | undefined,
  now: number,
  policy: Policy = ACCOUNT_POLICY
): ThrottleState {
  const stale =
    !state ||
    (state.lockedUntil !== null && state.lockedUntil <= now) ||
    now - state.firstAttemptAt >= policy.lockMs;
  const attempts = (stale ? 0 : state!.attempts) + 1;
  const firstAttemptAt = stale ? now : state!.firstAttemptAt;
  return { attempts, firstAttemptAt, lockedUntil: attempts >= policy.max ? now + policy.lockMs : null };
}

// Attempts on the same key are handled one at a time inside a server process, so a burst of
// parallel guesses cannot all be checked before the last allowed failure is recorded. (Across several
// server processes the database row still counts every failure; only the strict ordering is per process.)
const queues = new Map<string, Promise<unknown>>();

// Runs `task` after the tasks already queued for `key`; a failing task does not stop the ones behind it.
async function serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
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

/** Runs `task` one at a time with the others of the same account (email): the sign-in checks of the login route. */
export function serializeByAccount<T>(email: string, task: () => Promise<T>): Promise<T> {
  return serialize(throttleKey(email), task);
}

/** Runs `task` one at a time with the others of the same scope and value (for example the IP address or the recovery email). */
export function serializeBy<T>(scope: Scope, value: string, task: () => Promise<T>): Promise<T> {
  return serialize(scopedKey(scope, value), task);
}

/** Seconds a key stays locked, or 0 when the action may go ahead. */
export async function lockRemainingSecondsFor(scope: Scope, value: string, now = Date.now()): Promise<number> {
  const [row] = await db.select().from(loginThrottle).where(eq(loginThrottle.key, scopedKey(scope, value)));
  return Math.ceil(lockRemainingMs(row, now) / 1000);
}

/** Records one event (a failed sign-in, a recovery request); returns whether it triggered the lock. */
export async function registerEventFor(
  scope: Scope,
  value: string,
  policy: Policy,
  now = Date.now()
): Promise<{ attempts: number; lockedNow: boolean }> {
  const key = scopedKey(scope, value);
  // Created outside the transaction: INSERT IGNORE followed by SELECT ... FOR UPDATE inside it can deadlock.
  await db.insert(loginThrottle).ignore().values({ key, attempts: 0, firstAttemptAt: now, lockedUntil: null });
  const next = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(loginThrottle).where(eq(loginThrottle.key, key)).for("update");
    const state = stateAfterFailure(row.attempts === 0 ? undefined : row, now, policy);
    await tx.update(loginThrottle).set(state).where(eq(loginThrottle.key, key));
    return state;
  });
  return { attempts: next.attempts, lockedNow: next.lockedUntil !== null };
}

/** Forgets the counter of a key (after a success), whatever its state. */
export async function clearThrottleFor(scope: Scope, value: string): Promise<void> {
  await db.delete(loginThrottle).where(eq(loginThrottle.key, scopedKey(scope, value)));
}

/** Seconds the account stays locked, or 0 when a sign-in attempt may go ahead. */
export const lockRemainingSeconds = (email: string, now = Date.now()) => lockRemainingSecondsFor("account", email, now);

/** Records a failed sign-in; returns whether this failure locked the account. */
export const registerFailure = (email: string, now = Date.now()) =>
  registerEventFor("account", email, ACCOUNT_POLICY, now);

/** Forgets the failed attempts of an email (after a successful sign-in or a password reset). */
export const clearThrottle = (email: string) => clearThrottleFor("account", email);
