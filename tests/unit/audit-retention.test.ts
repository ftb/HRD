import { describe, expect, it } from "vitest";
import { cutoffDate, retentionMonths } from "@/lib/audit-retention";

describe("audit retention settings", () => {
  it("defaults to 3 months and accepts whole numbers; 0 turns it off", () => {
    expect(retentionMonths({})).toBe(3);
    expect(retentionMonths({ AUDIT_RETENTION_MONTHS: "6" })).toBe(6);
    expect(retentionMonths({ AUDIT_RETENTION_MONTHS: "0" })).toBe(0);
    for (const bad of ["abc", "-1", "2.5", "1e2", "9999"]) {
      expect(retentionMonths({ AUDIT_RETENTION_MONTHS: bad })).toBe(3);
    }
  });
});

describe("cutoffDate", () => {
  const at = (iso: string, months: number) => cutoffDate(new Date(iso), months).toISOString();

  it("subtracts calendar months and keeps the time of day", () => {
    expect(at("2026-12-04T07:02:03.000Z", 3)).toBe("2026-09-04T07:02:03.000Z");
    expect(at("2026-02-10T00:00:00.000Z", 3)).toBe("2025-11-10T00:00:00.000Z");
  });

  it("does not overflow into the next month when the day does not exist", () => {
    expect(at("2026-05-31T12:00:00.000Z", 3)).toBe("2026-02-28T12:00:00.000Z");
    expect(at("2024-05-31T12:00:00.000Z", 3)).toBe("2024-02-29T12:00:00.000Z");
    expect(at("2026-03-31T12:00:00.000Z", 1)).toBe("2026-02-28T12:00:00.000Z");
  });
});
