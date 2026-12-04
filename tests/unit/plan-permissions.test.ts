import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, pool: {} }));

import { planPermissions } from "@/lib/plan-permissions";
import type { SessionData } from "@/lib/session";

const session = (uid: number, role: string): SessionData => ({ uid, role, exp: 9_999_999_999, sid: "test-session-id-0000" });

// Employee 10 reports to manager 20 (by id). Employee 11 reports to someone else.
const employee10 = { id: 10, managerId: 20 };
const employee11 = { id: 11, managerId: 21 };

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
    expect(planPermissions(session(10, "employee"), employee10)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("employee on someone else's plan: nothing", () => {
    expect(planPermissions(session(10, "employee"), employee11)).toEqual(NONE);
  });

  it("manager on a direct report's plan ", () => {
    expect(planPermissions(session(20, "manager"), employee10)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
    });
  });

  it("a report whose manager is only written as a name has no manager with powers", () => {
    const nameOnly = { id: 12, managerId: null };
    expect(planPermissions(session(20, "manager"), nameOnly)).toEqual(NONE);
  });

  it("manager on a plan of someone who does not report to them: nothing", () => {
    expect(planPermissions(session(20, "manager"), employee11)).toEqual(NONE);
  });

  it("manager on their own plan acts as an employee, not as a manager", () => {
    const own = { id: 20, managerId: 30 };
    expect(planPermissions(session(20, "manager"), own)).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("manager is not a manager of themselves even if manager_id points to themselves", () => {
    const own = { id: 20, managerId: 20 };
    const p = planPermissions(session(20, "manager"), own);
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
    expect(planPermissions(session(99, role), employee10)).toEqual(all);
    expect(planPermissions(session(99, role), employee11)).toEqual(all);
  });

  it("only administrators and HR can edit plan structure", () => {
    expect(planPermissions(session(20, "manager"), employee10).canEditPlan).toBe(false);
    expect(planPermissions(session(10, "employee"), employee10).canEditPlan).toBe(false);
  });

  it("an unknown role gets no privileges", () => {
    expect(planPermissions(session(99, "intern"), employee10)).toEqual(NONE);
  });
});
