import { describe, expect, it } from "vitest";
import { formatSignedDate } from "@/lib/dates";

describe("formatSignedDate", () => {
  const ms = Date.parse("2026-12-10T09:30:00Z");

  it("formats the day in the language of the person", () => {
    expect(formatSignedDate(ms, "it")).toBe("10/12/2026");
    expect(formatSignedDate(ms, "en")).toBe("12/10/2026");
    expect(formatSignedDate(ms, "de")).toBe("10.12.2026");
  });

  it("has a short form with the two-digit year", () => {
    expect(formatSignedDate(ms, "it", true)).toBe("10/12/26");
  });

  it("is empty for a signature without a date", () => {
    expect(formatSignedDate(null, "it")).toBe("");
    expect(formatSignedDate(undefined, "it")).toBe("");
  });

  it("does not move the day with the time zone of the server", () => {
    expect(formatSignedDate(Date.parse("2026-12-10T23:30:00Z"), "it")).toBe("10/12/2026");
  });
});
