import { describe, expect, it } from "vitest";
import {
  BOX_KEYS,
  boxOf,
  compareReadiness,
  compareRisk,
  coverageOf,
  featuresFromSettings,
  isLowBox,
  isTopTalent,
  parseLevel,
  parseRatings,
  parseReadiness,
  riskLevel,
  riskScore,
} from "@/lib/talent-rules";

describe("levels", () => {
  it("accepts 1, 2 and 3 as numbers or numeric text, nothing else", () => {
    expect(parseLevel(1)).toBe(1);
    expect(parseLevel("3")).toBe(3);
    for (const bad of [0, 4, 2.5, "", " ", "x", null, undefined, true, [], {}]) expect(parseLevel(bad)).toBeNull();
  });
});

describe("9-box", () => {
  it("places a person by potential (row) and performance (column)", () => {
    expect(boxOf({ performance: 3, potential: 3 })).toBe("33");
    expect(boxOf({ performance: 1, potential: 3 })).toBe("31");
    expect(boxOf({ performance: 3, potential: 1 })).toBe("13");
    expect(boxOf({ performance: 2, potential: 2 })).toBe("22");
  });

  it("needs both values", () => {
    expect(boxOf({ performance: 3, potential: null })).toBeNull();
    expect(boxOf({ performance: null, potential: 2 })).toBeNull();
  });

  it("has nine boxes, high potential first", () => {
    expect(BOX_KEYS).toEqual(["31", "32", "33", "21", "22", "23", "11", "12", "13"]);
  });

  it("knows the top talent and the low box", () => {
    expect(["33", "32", "23"].every((b) => isTopTalent(b as never))).toBe(true);
    expect(isTopTalent("22")).toBe(false);
    expect(isTopTalent(null)).toBe(false);
    expect(isLowBox("11")).toBe(true);
    expect(isLowBox("12")).toBe(false);
  });
});

describe("retention risk", () => {
  it("multiplies the risk by the impact, medium impact while it is not set", () => {
    expect(riskScore({ flightRisk: 3, lossImpact: 3 })).toBe(9);
    expect(riskScore({ flightRisk: 2, lossImpact: null })).toBe(4);
    expect(riskScore({ flightRisk: null, lossImpact: 3 })).toBeNull();
  });

  it("is high from 6, medium from 3", () => {
    expect(riskLevel({ flightRisk: 3, lossImpact: 2 })).toBe("high");
    expect(riskLevel({ flightRisk: 2, lossImpact: 3 })).toBe("high");
    expect(riskLevel({ flightRisk: 3, lossImpact: 1 })).toBe("medium");
    expect(riskLevel({ flightRisk: 2, lossImpact: 2 })).toBe("medium");
    expect(riskLevel({ flightRisk: 1, lossImpact: 2 })).toBe("low");
    expect(riskLevel({ flightRisk: null, lossImpact: 3 })).toBeNull();
  });

  it("sorts the most worrying first and the unrated last", () => {
    const r = (flightRisk: 1 | 2 | 3 | null, lossImpact: 1 | 2 | 3 | null) => ({ performance: null, potential: null, flightRisk, lossImpact });
    const list = [r(1, 1), r(null, 3), r(3, 3), r(3, 1), r(2, 3)];
    list.sort(compareRisk);
    expect(list.map((x) => riskScore(x))).toEqual([9, 6, 3, 1, null]);
  });
});

describe("ratings in a request", () => {
  it("reads values as numbers or text and empty ones as null", () => {
    expect(parseRatings({ performance: "3", potential: 2, flightRisk: "", lossImpact: null, notes: "  ok " })).toEqual({
      value: { performance: 3, potential: 2, flightRisk: null, lossImpact: null, notes: "ok" },
    });
  });

  it("refuses a value out of the scale", () => {
    for (const bad of [0, 4, "alto", 1.5]) expect(parseRatings({ potential: bad })).toEqual({ error: "invalid_level" });
  });

  it("refuses an empty request and too long notes", () => {
    expect(parseRatings({})).toEqual({ error: "empty" });
    expect(parseRatings(null)).toEqual({ error: "empty" });
    expect(parseRatings({ notes: "   " })).toEqual({ error: "empty" });
    expect(parseRatings({ notes: "x".repeat(2001) })).toEqual({ error: "invalid_notes" });
    expect(parseRatings({ notes: 5 })).toEqual({ error: "invalid_notes" });
  });

  it("accepts notes alone", () => {
    expect(parseRatings({ notes: "solo note" })).toMatchObject({ value: { notes: "solo note", potential: null } });
  });
});

describe("succession", () => {
  it("knows the readiness values and their order", () => {
    expect(parseReadiness("ready_now")).toBe("ready_now");
    expect(parseReadiness("soon")).toBeNull();
    expect(parseReadiness(1)).toBeNull();
    expect(["3_plus_years", "ready_now", "1_2_years"].sort((a, b) => compareReadiness(a as never, b as never))).toEqual([
      "ready_now",
      "1_2_years",
      "3_plus_years",
    ]);
  });

  it("covers a role when someone is ready now, partly when only later, not at all without successors", () => {
    expect(coverageOf(["1_2_years", "ready_now"])).toBe("covered");
    expect(coverageOf(["1_2_years", "3_plus_years"])).toBe("partial");
    expect(coverageOf([])).toBe("none");
  });
});

describe("optional features", () => {
  it("are on only when the setting is exactly true", () => {
    expect(featuresFromSettings({})).toEqual({ pools: false, succession: false });
    expect(featuresFromSettings({ feature_talent_pools: "true", feature_succession: "false" })).toEqual({ pools: true, succession: false });
    expect(featuresFromSettings({ feature_talent_pools: "TRUE", feature_succession: "1" })).toEqual({ pools: false, succession: false });
  });
});
