import { describe, expect, it } from "vitest";
import { canOpenSection, parseSectionTab, SECTION_TABS, usesSidebarShell } from "@/lib/shell";

describe("layout by role", () => {
  it("HR and administrators get the side navigation, everyone else the navigation bar", () => {
    expect(usesSidebarShell("hr")).toBe(true);
    expect(usesSidebarShell("administrator")).toBe(true);
    for (const role of ["employee", "manager", null, undefined] as const) expect(usesSidebarShell(role)).toBe(false);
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

describe("which sections a role may open", () => {
  it("administrators have every section", () => {
    for (const tab of SECTION_TABS) expect(canOpenSection("administrator", tab)).toBe(true);
  });

  it("HR has every section but Administration", () => {
    for (const tab of SECTION_TABS.filter((t) => t !== "admin")) expect(canOpenSection("hr", tab)).toBe(true);
    expect(canOpenSection("hr", "admin")).toBe(false);
  });

  it("a manager has the talent section for the team and nothing else besides the plans", () => {
    expect(canOpenSection("manager", "talent")).toBe(true);
    expect(canOpenSection("manager", "plans")).toBe(true);
    for (const tab of SECTION_TABS.filter((t) => t !== "talent")) expect(canOpenSection("manager", tab)).toBe(false);
  });

  it("an employee only has the plans", () => {
    expect(canOpenSection("employee", "plans")).toBe(true);
    for (const tab of SECTION_TABS) expect(canOpenSection("employee", tab)).toBe(false);
    expect(canOpenSection(null, "talent")).toBe(false);
  });
});
