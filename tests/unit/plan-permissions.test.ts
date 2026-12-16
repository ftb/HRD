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
  underReview: false,
  closed: false,
  needsReviewToEdit: false,
};

describe("planPermissions", () => {
  it("employee on their own plan: progress and own signature only", () => {
    expect(planPermissions(session(10, "employee"), employee10, "in_progress")).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("employee on someone else's plan: nothing", () => {
    expect(planPermissions(session(10, "employee"), employee11, "in_progress")).toEqual(NONE);
  });

  it("manager on a direct report's plan ", () => {
    expect(planPermissions(session(20, "manager"), employee10, "in_progress")).toEqual({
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
    expect(planPermissions(session(20, "manager"), nameOnly, "in_progress")).toEqual(NONE);
  });

  it("manager on a plan of someone who does not report to them: nothing", () => {
    expect(planPermissions(session(20, "manager"), employee11, "in_progress")).toEqual(NONE);
  });

  it("manager on their own plan acts as an employee, not as a manager", () => {
    const own = { id: 20, managerId: 30 };
    expect(planPermissions(session(20, "manager"), own, "in_progress")).toEqual({
      ...NONE,
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
    });
  });

  it("manager is not a manager of themselves even if manager_id points to themselves", () => {
    const own = { id: 20, managerId: 20 };
    const p = planPermissions(session(20, "manager"), own, "in_progress");
    expect(p.canSignAsManager).toBe(false);
    expect(p.canAddReview).toBe(false);
  });

  it.each(["hr", "administrator"])("%s: everything on any plan", (role) => {
    const all = {
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
      canEditPlan: false, // a started plan has to be put under review before it is modified
      underReview: false,
      closed: false,
      needsReviewToEdit: true,
    };
    expect(planPermissions(session(99, role), employee10, "in_progress")).toEqual(all);
    expect(planPermissions(session(99, role), employee11, "in_progress")).toEqual(all);
  });

  it.each(["hr", "administrator"])("%s: can edit the plan itself only in a draft or under review", (role) => {
    for (const status of ["draft", "under_review"]) {
      const p = planPermissions(session(99, role), employee10, status);
      expect(p.canEditPlan).toBe(true);
      expect(p.needsReviewToEdit).toBe(false);
    }
    for (const status of ["in_progress", "needs_attention", "completed"]) {
      const p = planPermissions(session(99, role), employee10, status);
      expect(p.canEditPlan).toBe(false);
      expect(p.needsReviewToEdit).toBe(true);
      // everything else stays open to them
      expect(p.canChangeStatus && p.canUpdateProgress && p.canAddReview).toBe(true);
    }
  });

  it.each(["hr", "administrator"])("%s: under review they can do everything", (role) => {
    expect(planPermissions(session(99, role), employee10, "under_review")).toEqual({
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
      canEditPlan: true,
      underReview: true,
      closed: false,
      needsReviewToEdit: false,
    });
  });

  it("under review the employee and the manager can only see the plan", () => {
    const seeOnly = { ...NONE, canView: true, underReview: true };
    expect(planPermissions(session(10, "employee"), employee10, "under_review")).toEqual(seeOnly);
    expect(planPermissions(session(20, "manager"), employee10, "under_review")).toEqual(seeOnly);
    // a manager looking at their own plan is an employee there: same
    expect(planPermissions(session(20, "manager"), { id: 20, managerId: 30 }, "under_review")).toEqual(seeOnly);
    // and still nothing for someone who may not see it
    expect(planPermissions(session(11, "employee"), employee10, "under_review")).toEqual({ ...NONE, underReview: true });
  });

  it("a completed (closed) plan: employee and manager can only read it; HR and administrators keep their rights but cannot edit it", () => {
    const readOnly = { ...NONE, canView: true, closed: true };
    expect(planPermissions(session(10, "employee"), employee10, "completed")).toEqual(readOnly);
    expect(planPermissions(session(20, "manager"), employee10, "completed")).toEqual(readOnly);
    expect(planPermissions(session(20, "manager"), { id: 20, managerId: 30 }, "completed")).toEqual(readOnly);
    expect(planPermissions(session(11, "employee"), employee10, "completed")).toEqual({ ...NONE, closed: true });
    for (const role of ["hr", "administrator"]) {
      expect(planPermissions(session(99, role), employee10, "completed")).toEqual({
        canView: true,
        canUpdateProgress: true,
        canSignAsEmployee: true,
        canSignAsManager: true,
        canChangeStatus: true,
        canAddReview: true,
        canEditPlan: false,
        underReview: false,
        closed: true,
        needsReviewToEdit: true,
      });
    }
  });

  it("only administrators and HR can edit plan structure", () => {
    expect(planPermissions(session(20, "manager"), employee10, "in_progress").canEditPlan).toBe(false);
    expect(planPermissions(session(10, "employee"), employee10, "in_progress").canEditPlan).toBe(false);
  });

  it("an unknown role gets no privileges", () => {
    expect(planPermissions(session(99, "intern"), employee10, "in_progress")).toEqual(NONE);
  });
});
