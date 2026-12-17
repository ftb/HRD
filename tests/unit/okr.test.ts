import { describe, expect, it } from "vitest";
import { checkKeyResult, checkObjective, keyResultProgress, objectiveProgress } from "@/lib/okr";

describe("keyResultProgress", () => {
  it("is how far the current value is from the start to the target, from 0 to 100", () => {
    expect(keyResultProgress(0, 100, 0)).toBe(0);
    expect(keyResultProgress(0, 100, 40)).toBe(40);
    expect(keyResultProgress(0, 100, 100)).toBe(100);
    expect(keyResultProgress(10, 20, 15)).toBe(50);
  });

  it("never goes outside 0 and 100", () => {
    expect(keyResultProgress(0, 100, 150)).toBe(100);
    expect(keyResultProgress(0, 100, -20)).toBe(0);
  });

  it("works when the target is lower than the start (a value to bring down)", () => {
    expect(keyResultProgress(12, 5, 12)).toBe(0);
    expect(keyResultProgress(12, 4, 8)).toBe(50);
    expect(keyResultProgress(12, 5, 5)).toBe(100);
    expect(keyResultProgress(12, 5, 20)).toBe(0);
  });

  it("is 0 for a start equal to the target or for values that are not numbers", () => {
    expect(keyResultProgress(5, 5, 5)).toBe(0);
    expect(keyResultProgress(0, 10, Number.NaN)).toBe(0);
    expect(keyResultProgress(0, Number.POSITIVE_INFINITY, 3)).toBe(0);
  });
});

describe("objectiveProgress", () => {
  it("averages its key results, 0 with none", () => {
    expect(objectiveProgress([])).toBe(0);
    expect(
      objectiveProgress([
        { startValue: 0, targetValue: 10, currentValue: 10 },
        { startValue: 0, targetValue: 10, currentValue: 0 },
        { startValue: 0, targetValue: 10, currentValue: 5 },
      ])
    ).toBe(50);
  });
});

describe("checkObjective", () => {
  it("needs a title, trims it and limits the lengths", () => {
    expect(checkObjective({ title: "  Guidare un team  " })).toEqual({ title: "Guidare un team" });
    expect(checkObjective({})).toEqual({ problem: "title_required" });
    expect(checkObjective({ title: "   " })).toEqual({ problem: "title_required" });
    expect(checkObjective({ title: "x".repeat(201) })).toEqual({ problem: "title_too_long" });
    expect(checkObjective({ title: "ok", description: "x".repeat(2001) })).toEqual({ problem: "description_too_long" });
  });

  it("for a change only checks what is sent, and an empty description clears it", () => {
    expect(checkObjective({ description: "" }, true)).toEqual({ description: null });
    expect(checkObjective({ title: "Nuovo" }, true)).toEqual({ title: "Nuovo" });
    expect(checkObjective({ title: "" }, true)).toEqual({ problem: "title_required" });
  });
});

describe("checkKeyResult", () => {
  it("a new one needs a title and a target; start defaults to 0 and current to the start", () => {
    expect(checkKeyResult({ title: "Clienti", targetValue: 20 })).toEqual({
      values: { title: "Clienti", unit: "", startValue: 0, targetValue: 20, currentValue: 0 },
    });
    expect(checkKeyResult({ title: "Giorni", unit: " giorni ", startValue: "12", targetValue: "5" })).toEqual({
      values: { title: "Giorni", unit: "giorni", startValue: 12, targetValue: 5, currentValue: 12 },
    });
  });

  it("refuses a missing title or target, values that are not numbers, and a target equal to the start", () => {
    expect(checkKeyResult({ targetValue: 5 })).toEqual({ problem: "title_required" });
    expect(checkKeyResult({ title: "x" })).toEqual({ problem: "value_invalid" });
    expect(checkKeyResult({ title: "x", targetValue: "abc" })).toEqual({ problem: "value_invalid" });
    expect(checkKeyResult({ title: "x", targetValue: "" })).toEqual({ problem: "value_invalid" });
    expect(checkKeyResult({ title: "x", startValue: 5, targetValue: 5 })).toEqual({ problem: "start_equals_target" });
    expect(checkKeyResult({ title: "x", targetValue: 1, unit: "u".repeat(33) })).toEqual({ problem: "unit_too_long" });
    expect(checkKeyResult({ title: "x", targetValue: 1, unit: 5 })).toEqual({ problem: "unit_too_long" });
  });

  it("a change keeps what is not sent", () => {
    const existing = { title: "Clienti", unit: "n", startValue: 0, targetValue: 20, currentValue: 5 };
    expect(checkKeyResult({ currentValue: 8 }, existing)).toEqual({ values: { ...existing, currentValue: 8 } });
    expect(checkKeyResult({ targetValue: 0 }, existing)).toEqual({ problem: "start_equals_target" });
    expect(checkKeyResult({ targetValue: 40 }, existing)).toEqual({ values: { ...existing, targetValue: 40 } });
  });
});
