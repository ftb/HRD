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

import { ACCOUNT_POLICY, FORGOT_EMAIL_POLICY, FORGOT_IP_POLICY, ipPolicy, scopedKey } from "@/lib/login-throttle";

describe("policies and keys", () => {
  it("an address tolerates 20 failures, not 3, and the lock is one hour", () => {
    expect(ACCOUNT_POLICY).toEqual({ max: 3, lockMs: LOCK_MS });
    expect(ipPolicy()).toEqual({ max: 20, lockMs: LOCK_MS });
    let state: ThrottleState | undefined;
    for (let i = 1; i <= 19; i++) state = stateAfterFailure(state, T0 + i, ipPolicy());
    expect(state!.lockedUntil).toBeNull();
    state = stateAfterFailure(state, T0 + 20, ipPolicy());
    expect(state.lockedUntil).toBe(T0 + 20 + LOCK_MS);
  });

  it("LOGIN_IP_MAX_ATTEMPTS changes the address limit, but never below 3", () => {
    const env = process.env as Record<string, string | undefined>;
    env.LOGIN_IP_MAX_ATTEMPTS = "50";
    expect(ipPolicy().max).toBe(50);
    env.LOGIN_IP_MAX_ATTEMPTS = "1";
    expect(ipPolicy().max).toBe(20);
    env.LOGIN_IP_MAX_ATTEMPTS = "abc";
    expect(ipPolicy().max).toBe(20);
    delete env.LOGIN_IP_MAX_ATTEMPTS;
  });

  it("recovery emails: 3 per address, 10 per IP", () => {
    expect(FORGOT_EMAIL_POLICY.max).toBe(3);
    expect(FORGOT_IP_POLICY.max).toBe(10);
  });

  it("each scope has its own keys, so a crafted email cannot hit another kind of counter", () => {
    expect(scopedKey("ip", "1.2.3.4")).not.toBe(scopedKey("account", "1.2.3.4"));
    expect(scopedKey("account", "ip\u00001.2.3.4")).not.toBe(scopedKey("ip", "1.2.3.4"));
    expect(scopedKey("forgot-email", "a@x.it")).not.toBe(scopedKey("account", "a@x.it"));
    expect(scopedKey("ip", "2001:DB8::1")).toBe(scopedKey("ip", "2001:db8::1"));
  });
});
