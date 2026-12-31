import { describe, expect, it } from "vitest";
import { isIsoDate, planDatesProblem, addMonths } from "@/lib/plan-dates";
import { formatPlanDate } from "@/lib/dates";

describe("isIsoDate", () => {
  it("accepts real calendar days only", () => {
    expect(isIsoDate("2026-12-10")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("2026-1-5")).toBe(false);
    expect(isIsoDate("10/12/2026")).toBe(false);
    expect(isIsoDate("2026-12-10T10:00:00Z")).toBe(false);
    expect(isIsoDate(20261210)).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });
});

describe("planDatesProblem", () => {
  it("requires the planned end date", () => {
    for (const end of [undefined, null, ""]) expect(planDatesProblem("2026-01-01", end)).toBe("end_required");
  });

  it("rejects an end date that is not a day", () => {
    expect(planDatesProblem("2026-01-01", "soon")).toBe("end_invalid");
    expect(planDatesProblem("2026-01-01", "2026-02-30")).toBe("end_invalid");
  });

  it("keeps the start date before (or on) the end date", () => {
    expect(planDatesProblem("2026-06-01", "2026-05-31")).toBe("end_before_start");
    expect(planDatesProblem("2026-06-01", "2026-06-01")).toBeNull();
    expect(planDatesProblem("2026-06-01", "2026-12-31")).toBeNull();
    expect(planDatesProblem("nope", "2026-12-31")).toBe("start_invalid");
  });

  it("a missing start date is fine as long as the end date is there", () => {
    expect(planDatesProblem(undefined, "2026-12-31")).toBeNull();
    expect(planDatesProblem("", "2026-12-31")).toBeNull();
  });
});

describe("formatPlanDate", () => {
  it("writes the day in the language of the interface, without time-zone shifts", () => {
    expect(formatPlanDate("2026-06-15", "it")).toBe("15/06/2026");
    expect(formatPlanDate("2026-06-15", "en-US")).toBe("06/15/2026");
    expect(formatPlanDate(null, "it")).toBe("");
    expect(formatPlanDate("soon", "it")).toBe("soon");
  });
});

describe("addMonths", () => {
  it("adds whole months", () => {
    expect(addMonths("2026-01-15", 6)).toBe("2026-07-15");
    expect(addMonths("2026-03-10", 12)).toBe("2027-03-10");
  });

  it("clamps to the last day of a shorter month", () => {
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29"); // leap year
    expect(addMonths("2028-02-29", 12)).toBe("2029-02-28");
  });

  it("crosses the year", () => {
    expect(addMonths("2026-12-31", 6)).toBe("2027-06-30");
  });
});
