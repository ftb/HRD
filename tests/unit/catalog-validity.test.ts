import { describe, expect, it } from "vitest";
import { catalogStatus, isInUse, parseValidity, utcToday, visibleCatalogItems } from "@/lib/catalog-validity";

const item = (active: boolean, validFrom: string | null, validTo: string | null) => ({ active, validFrom, validTo });
const TODAY = "2026-12-21";

describe("catalogStatus", () => {
  it("is in use when active and with no dates", () => {
    expect(catalogStatus(item(true, null, null), TODAY)).toBe("in_use");
  });

  it("the switch wins over the dates", () => {
    expect(catalogStatus(item(false, null, null), TODAY)).toBe("inactive");
    expect(catalogStatus(item(false, "2026-01-01", "2027-01-01"), TODAY)).toBe("inactive");
  });

  it("is scheduled before the start day and expired after the end day", () => {
    expect(catalogStatus(item(true, "2026-12-22", null), TODAY)).toBe("scheduled");
    expect(catalogStatus(item(true, null, "2026-12-20"), TODAY)).toBe("expired");
  });

  it("the start day and the end day themselves are still in use", () => {
    expect(isInUse(item(true, TODAY, TODAY), TODAY)).toBe(true);
    expect(isInUse(item(true, "2026-12-01", "2026-12-21"), TODAY)).toBe(true);
    expect(isInUse(item(true, "2026-12-21", "2027-01-01"), TODAY)).toBe(true);
  });

  it("uses the UTC day", () => {
    expect(utcToday(new Date("2026-12-21T23:30:00Z"))).toBe("2026-12-21");
  });
});

describe("parseValidity", () => {
  it("reads nothing when nothing is sent", () => {
    expect(parseValidity({})).toEqual({ ok: true, changes: {} });
  });

  it("reads the switch and the dates, and clears a date with null or an empty text", () => {
    expect(parseValidity({ active: false, validFrom: "2026-01-01", validTo: "2026-12-31" })).toEqual({
      ok: true,
      changes: { active: false, validFrom: "2026-01-01", validTo: "2026-12-31" },
    });
    expect(parseValidity({ validFrom: null, validTo: "" })).toEqual({ ok: true, changes: { validFrom: null, validTo: null } });
  });

  it("refuses what is not a switch or a real day", () => {
    expect(parseValidity({ active: "no" })).toMatchObject({ ok: false, problem: "active_invalid" });
    expect(parseValidity({ validFrom: "2026-02-30" })).toMatchObject({ ok: false, problem: "from_invalid" });
    expect(parseValidity({ validTo: "tomorrow" })).toMatchObject({ ok: false, problem: "to_invalid" });
  });

  it("refuses an end day before the start day, also against the stored one", () => {
    expect(parseValidity({ validFrom: "2026-06-01", validTo: "2026-05-31" })).toMatchObject({ ok: false, problem: "to_before_from" });
    expect(parseValidity({ validTo: "2026-05-31" }, { validFrom: "2026-06-01", validTo: null })).toMatchObject({ ok: false, problem: "to_before_from" });
    expect(parseValidity({ validTo: null }, { validFrom: "2026-06-01", validTo: "2026-05-31" })).toMatchObject({ ok: true });
  });
});

describe("visibleCatalogItems", () => {
  const items = [
    { id: 1, ...item(true, null, null) },
    { id: 2, ...item(false, null, null) },
    { id: 3, ...item(true, "2027-01-01", null) },
  ];

  it("gives everything, with its status, to administrators, HR and HR Development", () => {
    for (const role of ["administrator", "hr", "hr_development"]) {
      const seen = visibleCatalogItems(items, role, TODAY);
      expect(seen.map((i) => i.id)).toEqual([1, 2, 3]);
      expect(seen.map((i) => i.validityStatus)).toEqual(["in_use", "inactive", "scheduled"]);
    }
  });

  it("gives only the ones in use to everybody else", () => {
    for (const role of ["manager", "employee", undefined]) {
      expect(visibleCatalogItems(items, role, TODAY).map((i) => i.id)).toEqual([1]);
    }
  });
});
