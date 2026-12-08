import { describe, expect, it } from "vitest";
import { parseSectionTab, SECTION_TABS, usesSidebarShell } from "@/lib/shell";
import { usesThemedShell } from "@/lib/theme";

describe("layout by role", () => {
  it("HR and administrators get the side navigation, everyone else the navigation bar", () => {
    expect(usesSidebarShell("hr_director")).toBe(true);
    expect(usesSidebarShell("administrator")).toBe(true);
    for (const role of ["employee", "manager", null, undefined] as const) expect(usesSidebarShell(role)).toBe(false);
  });

  it("every role has exactly one layout: sidebar xor themed bar", () => {
    for (const role of ["employee", "manager", "hr_director", "administrator"] as const) {
      expect(usesSidebarShell(role)).not.toBe(usesThemedShell(role));
    }
  });
});

describe("?tab= values", () => {
  it("accepts the sections and nothing else", () => {
    for (const tab of SECTION_TABS) expect(parseSectionTab(tab)).toBe(tab);
    for (const bad of ["plans", "profile", "", "ADMIN", "admin ", null, undefined, 3, "__proto__"]) {
      expect(parseSectionTab(bad)).toBeNull();
    }
  });
});
