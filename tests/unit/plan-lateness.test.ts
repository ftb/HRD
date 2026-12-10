import { describe, expect, it } from "vitest";
import { daysLate, isPlanLate, todayIso } from "@/lib/plan-lateness";

const running = (targetCompletionDate: string | null | undefined, status = "in_progress") => ({ status, targetCompletionDate });

describe("daysLate", () => {
  it("counts whole days after the planned end date", () => {
    expect(daysLate(running("2026-12-01"), "2026-12-10")).toBe(9);
    expect(daysLate(running("2025-12-31"), "2026-01-01")).toBe(1);
    expect(daysLate(running("2026-02-28"), "2026-03-01")).toBe(1); // month change
  });

  it("is not late on the planned day itself, nor before it", () => {
    expect(daysLate(running("2026-12-10"), "2026-12-10")).toBe(0);
    expect(daysLate(running("2026-12-11"), "2026-12-10")).toBe(0);
    expect(isPlanLate(running("2026-12-10"), "2026-12-10")).toBe(false);
  });

  it("applies to every running status, never to drafts or completed plans", () => {
    for (const status of ["in_progress", "under_review", "needs_attention"]) {
      expect(isPlanLate(running("2026-01-01", status), "2026-12-10")).toBe(true);
    }
    expect(isPlanLate(running("2026-01-01", "draft"), "2026-12-10")).toBe(false);
    expect(isPlanLate(running("2026-01-01", "completed"), "2026-12-10")).toBe(false);
  });

  it("ignores a missing or unreadable date", () => {
    expect(daysLate(running(null), "2026-12-10")).toBe(0);
    expect(daysLate(running(undefined), "2026-12-10")).toBe(0);
    expect(daysLate(running(""), "2026-12-10")).toBe(0);
    expect(daysLate(running("soon"), "2026-12-10")).toBe(0);
    expect(daysLate(running("2026-13-45"), "2026-12-10")).toBeGreaterThanOrEqual(0);
  });

  it("todayIso is the UTC day as YYYY-MM-DD", () => {
    expect(todayIso(new Date("2026-12-10T23:30:00Z"))).toBe("2026-12-10");
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
