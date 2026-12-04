import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, pool: {} }));

import { canManageEmployee, canSeeSensitive, isManagerOf, stripSensitive } from "@/lib/employee-fields";
import { isPrivilegedRole } from "@/lib/auth-check";

const s = (uid: number, role: string) => ({ uid, role, exp: 9_999_999_999, sid: "test-session-id-0000" });
const emp = { id: 1, managerId: 2 };

describe("isPrivilegedRole", () => {
  it("is true only for administrator and hr_director", () => {
    expect(isPrivilegedRole("administrator")).toBe(true);
    expect(isPrivilegedRole("hr_director")).toBe(true);
    expect(isPrivilegedRole("manager")).toBe(false);
    expect(isPrivilegedRole("employee")).toBe(false);
    expect(isPrivilegedRole("")).toBe(false);
    expect(isPrivilegedRole(undefined)).toBe(false);
    expect(isPrivilegedRole(null)).toBe(false);
    expect(isPrivilegedRole("Administrator")).toBe(false);
  });
});

describe("isManagerOf", () => {
  it("matches by manager id", () => {
    expect(isManagerOf(s(2, "manager"), emp)).toBe(true);
  });
  it("does not match a different manager", () => {
    expect(isManagerOf(s(3, "manager"), emp)).toBe(false);
  });
  it("never matches a non-manager role", () => {
    expect(isManagerOf(s(2, "employee"), emp)).toBe(false);
    expect(isManagerOf(s(2, "administrator"), emp)).toBe(false);
  });
  it("an employee without manager_id has no manager, whatever name is written elsewhere", () => {
    expect(isManagerOf(s(77, "manager"), { id: 1, managerId: null })).toBe(false);
  });
  it("nobody is their own manager", () => {
    expect(isManagerOf(s(1, "manager"), { id: 1, managerId: 1 })).toBe(false);
  });
});

describe("canSeeSensitive / canManageEmployee", () => {
  it("self can see but not manage", () => {
    expect(canSeeSensitive(s(1, "employee"), emp)).toBe(true);
    expect(canManageEmployee(s(1, "employee"), emp)).toBe(false);
  });
  it("the manager can see and manage", () => {
    expect(canSeeSensitive(s(2, "manager"), emp)).toBe(true);
    expect(canManageEmployee(s(2, "manager"), emp)).toBe(true);
  });
  it("administrators and HR can see and manage", () => {
    for (const role of ["administrator", "hr_director"]) {
      expect(canSeeSensitive(s(99, role), emp)).toBe(true);
      expect(canManageEmployee(s(99, role), emp)).toBe(true);
    }
  });
  it("a colleague can do neither", () => {
    expect(canSeeSensitive(s(5, "employee"), emp)).toBe(false);
    expect(canManageEmployee(s(5, "employee"), emp)).toBe(false);
  });
});

describe("stripSensitive", () => {
  it("blanks phone and location and keeps the rest", () => {
    const out = stripSensitive({ id: 1, name: "A", phone: "123", location: "Rome" });
    expect(out).toEqual({ id: 1, name: "A", phone: null, location: null });
  });
});
