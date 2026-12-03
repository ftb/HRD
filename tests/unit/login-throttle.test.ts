import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, pool: {} }));

import {
  LOCK_MS,
  MAX_LOGIN_ATTEMPTS,
  lockRemainingMs,
  serializeByAccount,
  stateAfterFailure,
  throttleKey,
  type ThrottleState,
} from "@/lib/login-throttle";

const T0 = 1_800_000_000_000;

describe("login throttle rules", () => {
  it("allows three failed attempts, and the third one locks for one hour", () => {
    expect(MAX_LOGIN_ATTEMPTS).toBe(3);
    expect(LOCK_MS).toBe(60 * 60 * 1000);

    const first = stateAfterFailure(undefined, T0);
    expect(first).toEqual({ attempts: 1, firstAttemptAt: T0, lockedUntil: null });

    const second = stateAfterFailure(first, T0 + 1000);
    expect(second.attempts).toBe(2);
    expect(second.lockedUntil).toBeNull();

    const third = stateAfterFailure(second, T0 + 2000);
    expect(third.attempts).toBe(3);
    expect(third.lockedUntil).toBe(T0 + 2000 + LOCK_MS);
  });

  it("reports the remaining lock time, and none once it is over", () => {
    const locked: ThrottleState = { attempts: 3, firstAttemptAt: T0, lockedUntil: T0 + LOCK_MS };
    expect(lockRemainingMs(locked, T0 + 1000)).toBe(LOCK_MS - 1000);
    expect(lockRemainingMs(locked, T0 + LOCK_MS)).toBe(0);
    expect(lockRemainingMs(locked, T0 + LOCK_MS + 5)).toBe(0);
    expect(lockRemainingMs(undefined, T0)).toBe(0);
    expect(lockRemainingMs({ lockedUntil: null }, T0)).toBe(0);
  });

  it("starts again from one failure after the lock has ended", () => {
    const locked: ThrottleState = { attempts: 3, firstAttemptAt: T0, lockedUntil: T0 + LOCK_MS };
    expect(stateAfterFailure(locked, T0 + LOCK_MS + 1)).toEqual({
      attempts: 1,
      firstAttemptAt: T0 + LOCK_MS + 1,
      lockedUntil: null,
    });
  });

  it("forgets failures older than an hour, so slow guessing is not counted forever", () => {
    const old: ThrottleState = { attempts: 2, firstAttemptAt: T0, lockedUntil: null };
    expect(stateAfterFailure(old, T0 + LOCK_MS).attempts).toBe(1);
    expect(stateAfterFailure(old, T0 + LOCK_MS - 1).attempts).toBe(3);
  });

  it("keys are the same for any spelling of the email and never contain it", () => {
    expect(throttleKey(" Alex@Company.Internal ")).toBe(throttleKey("alex@company.internal"));
    expect(throttleKey("alex@company.internal")).not.toContain("alex");
    expect(throttleKey("a@x.it")).toHaveLength(64);
  });
});

describe("serializeByAccount", () => {
  it("runs attempts on the same account one after the other", async () => {
    const log: string[] = [];
    const task = (name: string, ms: number) => async () => {
      log.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, ms));
      log.push(`end ${name}`);
      return name;
    };
    const results = await Promise.all([
      serializeByAccount("a@x.it", task("1", 30)),
      serializeByAccount("A@x.it", task("2", 5)),
      serializeByAccount("a@x.it", task("3", 1)),
    ]);
    expect(results).toEqual(["1", "2", "3"]);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
  });

  it("does not make different accounts wait for each other", async () => {
    const log: string[] = [];
    await Promise.all([
      serializeByAccount("a@x.it", async () => {
        await new Promise((r) => setTimeout(r, 30));
        log.push("a");
      }),
      serializeByAccount("b@x.it", async () => {
        log.push("b");
      }),
    ]);
    expect(log).toEqual(["b", "a"]);
  });

  it("keeps going after a task fails", async () => {
    await expect(serializeByAccount("c@x.it", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(serializeByAccount("c@x.it", async () => "ok")).resolves.toBe("ok");
  });
});
