import { describe, expect, it } from "vitest";
import { isCatalogEditorRole, isPrivilegedRole, isRole, ROLES } from "../../src/lib/roles";
import { canOpenSection, SECTION_TABS, usesSidebarShell } from "../../src/lib/shell";

describe("roles", () => {
  it("knows the five roles and nothing else", () => {
    expect([...ROLES].sort()).toEqual(["administrator", "employee", "hr", "hr_development", "manager"]);
    for (const r of ROLES) expect(isRole(r)).toBe(true);
    for (const bad of ["admin", "HR", "hr_director", "", null, undefined, 3]) expect(isRole(bad)).toBe(false);
  });

  it("administrators, HR and HR Development are the privileged ones", () => {
    expect(ROLES.filter((r) => isPrivilegedRole(r))).toEqual(["administrator", "hr_development", "hr"]);
    expect(isPrivilegedRole(null)).toBe(false);
    expect(isPrivilegedRole("hr_director")).toBe(false);
  });

  it("only administrators and HR Development edit the catalogs", () => {
    expect(ROLES.filter((r) => isCatalogEditorRole(r))).toEqual(["administrator", "hr_development"]);
  });

  it("HR Development has the side navigation and every section, Administration included", () => {
    expect(usesSidebarShell("hr_development")).toBe(true);
    for (const tab of SECTION_TABS) expect(canOpenSection("hr_development", tab)).toBe(true);
  });

  it("HR still has no Administration", () => {
    expect(canOpenSection("hr", "admin")).toBe(false);
  });
});
