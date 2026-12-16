import { describe, expect, it } from "vitest";
import { allowedNextStatuses, isPlanStatus, PLAN_STATUSES, statusTransition } from "@/lib/plan-status";

describe("status sequence of a plan", () => {
  it("a draft goes only to in progress", () => {
    expect(allowedNextStatuses("draft", true)).toEqual(["in_progress"]);
    expect(allowedNextStatuses("draft", false)).toEqual(["in_progress"]);
    for (const to of ["completed", "under_review", "needs_attention"]) expect(statusTransition("draft", to, true)).toBe("invalid");
  });

  it("an in-progress plan goes to completed, or under review (HR and administrators only)", () => {
    expect(allowedNextStatuses("in_progress", true)).toEqual(["completed", "under_review"]);
    expect(allowedNextStatuses("in_progress", false)).toEqual(["completed"]);
    expect(statusTransition("in_progress", "completed", false)).toBe("ok");
    expect(statusTransition("in_progress", "under_review", false)).toBe("forbidden");
    expect(statusTransition("in_progress", "under_review", true)).toBe("ok");
    expect(statusTransition("in_progress", "draft", true)).toBe("invalid");
    expect(statusTransition("in_progress", "needs_attention", true)).toBe("invalid");
  });

  it("under review goes only back to in progress, and only HR and administrators bring it back", () => {
    expect(allowedNextStatuses("under_review", true)).toEqual(["in_progress"]);
    expect(allowedNextStatuses("under_review", false)).toEqual([]);
    expect(statusTransition("under_review", "in_progress", true)).toBe("ok");
    expect(statusTransition("under_review", "in_progress", false)).toBe("forbidden");
    for (const to of ["draft", "completed", "needs_attention"]) expect(statusTransition("under_review", to, true)).toBe("invalid");
  });

  it("a completed (closed) plan is reopened to in progress by HR and administrators only", () => {
    expect(allowedNextStatuses("completed", true)).toEqual(["in_progress"]);
    expect(allowedNextStatuses("completed", false)).toEqual([]);
    expect(statusTransition("completed", "in_progress", false)).toBe("forbidden");
    expect(statusTransition("completed", "in_progress", true)).toBe("ok");
    for (const to of ["draft", "under_review", "needs_attention"]) expect(statusTransition("completed", to, true)).toBe("invalid");
  });

  it("needs_attention can no longer be chosen; a plan still in it goes back to in progress", () => {
    for (const from of PLAN_STATUSES.filter((s) => s !== "needs_attention")) expect(statusTransition(from, "needs_attention", true)).toBe("invalid");
    expect(allowedNextStatuses("needs_attention", false)).toEqual(["in_progress"]);
    expect(statusTransition("needs_attention", "completed", true)).toBe("invalid");
  });

  it("the same status is not a change; unknown statuses are not valid", () => {
    for (const s of PLAN_STATUSES) expect(statusTransition(s, s, false)).toBe("same");
    expect(statusTransition("draft", "bogus", true)).toBe("invalid");
    expect(statusTransition("bogus", "in_progress", true)).toBe("invalid");
    expect(allowedNextStatuses("bogus", true)).toEqual([]);
    expect(isPlanStatus("completed")).toBe(true);
    expect(isPlanStatus("closed")).toBe(false);
    expect(isPlanStatus(3)).toBe(false);
  });
});
