import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, pool: {} }));

import { planPermissions } from "@/lib/plan-permissions";
import type { SessionData } from "@/lib/session";

const session = (uid: number, role: string): SessionData => ({ uid, role, exp: 9_999_999_999 });

// Employee 10 reports to manager 20 (by id). Employee 11 reports to someone else.
const employee10 = { id: 10, managerId: 20, managerName: "Mary Manager (VP)" };
const employee11 = { id: 11, managerId: 21, managerName: "Other Boss (VP)" };

const NONE = {
  canView: false,
  canUpdateProgress: false,
  canSignAsEmployee: false,
  canSignAsManager: false,
  canChangeStatus: false,
  canAddReview: false,
  canEditPlan: false,
};

describe("planPermissions", () => {
  it("employee on their own plan: progress and own signature only", () => {
    expect(planPermissions(session(10, "employee"), null, employee10)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("employee on someone else's plan: nothing", () => {
    expect(planPermissions(session(10, "employee"), null, employee11)).toEqual(NONE);
  });

  it("an employee who happens to be listed as manager by name is still not a manager", () => {
    const e = { id: 11, managerId: null, managerName: "Alice Employee (Lead)" };
    expect(planPermissions(session(10, "employee"), "Alice Employee", e)).toEqual(NONE);
  });

  it("manager on a direct report's plan (matched by id)", () => {
    expect(planPermissions(session(20, "manager"), "Mary Manager", employee10)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
    });
  });

  it("manager on a direct report's plan (matched by name, legacy seed rows)", () => {
    const legacy = { id: 12, managerId: null, managerName: "Mary Manager (VP Engineering)" };
    const p = planPermissions(session(20, "manager"), "Mary Manager", legacy);
    expect(p.canView).toBe(true);
    expect(p.canSignAsManager).toBe(true);
  });

  it("manager on a plan of someone who does not report to them: nothing", () => {
    expect(planPermissions(session(20, "manager"), "Mary Manager", employee11)).toEqual(NONE);
  });

  it("manager on their own plan acts as an employee, not as a manager", () => {
    const own = { id: 20, managerId: 30, managerName: "Big Boss" };
    expect(planPermissions(session(20, "manager"), "Mary Manager", own)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("manager is not a manager of themselves even if the name matches", () => {
    const own = { id: 20, managerId: null, managerName: "Mary Manager (self)" };
    const p = planPermissions(session(20, "manager"), "Mary Manager", own);
    expect(p.canSignAsManager).toBe(false);
    expect(p.canAddReview).toBe(false);
  });

  it.each(["hr_director", "administrator"])("%s: everything on any plan", (role) => {
    const all = {
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
      canEditPlan: true,
    };
    expect(planPermissions(session(99, role), null, employee10)).toEqual(all);
    expect(planPermissions(session(99, role), null, employee11)).toEqual(all);
  });

  it("only administrators and HR can edit plan structure", () => {
    expect(planPermissions(session(20, "manager"), "Mary Manager", employee10).canEditPlan).toBe(false);
    expect(planPermissions(session(10, "employee"), null, employee10).canEditPlan).toBe(false);
  });

  it("an unknown role gets no privileges", () => {
    expect(planPermissions(session(99, "intern"), null, employee10)).toEqual(NONE);
  });
});
