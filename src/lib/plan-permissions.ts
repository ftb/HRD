import { isPrivilegedRole } from "@/lib/auth-check";
import { EmployeeRef, isManagerOf } from "@/lib/employee-fields";
import type { SessionData } from "@/lib/session";
import type { PlanPermissions } from "@/types";

/** Plan statuses in which the plan itself (fields, goals, budget) can be changed. A started plan has to be put under review first. */
export const EDITABLE_PLAN_STATUSES = ["draft", "under_review"] as const;

/**
 * Error returned when someone tries to change a started plan that is not under review.
 */
export const PLAN_REVIEW_REQUIRED_MESSAGE =
  "A plan that has started can only be modified while it is under review: put it under review first.";

/**
 * Single source of truth for who can do what on a development plan.
 *
 *  - employee: sees only their own plan; may update goal progress and sign as the employee
 *  - manager:  sees their own plan (as an employee) and the plans of their direct reports; on a
 *              report's plan may update progress, sign as the manager, change the status (but not put
 *              it under review) and add reviews
 *  - administrator / hr / hr_development (the privileged roles, see isPrivilegedRole): see and change
 *              everything; they change the plan itself (fields, goals) only while it is a draft or under
 *              review, so a started plan has to be put under review first
 *  - under review, or completed (closed): employee and manager can only see the plan; nothing else
 *
 * The API enforces these flags and returns them with each plan so the UI shows matching buttons.
 */
export function planPermissions(
  session: SessionData,
  owner: EmployeeRef,
  status: string
): PlanPermissions {
  const privileged = isPrivilegedRole(session.role);
  const isOwner = owner.id === session.uid;
  const isReportingManager = !isOwner && isManagerOf(session, owner);
  const canView = privileged || isOwner || isReportingManager;
  const underReview = status === "under_review";
  const editableStatus = (EDITABLE_PLAN_STATUSES as readonly string[]).includes(status);

  const closed = status === "completed";

  // While the plan is under review or closed only the privileged roles (HR, HR Development, administrators) can act on it
  // (a closed plan is reopened by them, see plan-status.ts).
  const open = privileged || !(underReview || closed);

  return {
    canView,
    canUpdateProgress: canView && open,
    canSignAsEmployee: open && (privileged || isOwner),
    canSignAsManager: open && (privileged || isReportingManager),
    canChangeStatus: open && (privileged || isReportingManager),
    canAddReview: open && (privileged || isReportingManager),
    canEditPlan: privileged && editableStatus,
    underReview,
    closed,
    needsReviewToEdit: privileged && !editableStatus,
  };
}
