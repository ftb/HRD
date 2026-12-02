import { isPrivilegedRole } from "@/lib/auth-check";
import { EmployeeRef, isManagerOf } from "@/lib/employee-fields";
import type { SessionData } from "@/lib/session";
import type { PlanPermissions } from "@/types";

/**
 * Single source of truth for who can do what on a development plan.
 *
 *  - employee: sees only their own plan; may update goal progress and sign as the employee
 *  - manager:  sees their own plan (as an employee) and the plans of their direct reports; on a
 *              report's plan may update progress, sign as the manager, change the status and add reviews
 *  - hr_director / administrator: see and change everything
 *
 * The API enforces these flags and returns them with each plan so the UI shows matching buttons.
 */
export function planPermissions(
  session: SessionData,
  callerName: string | null,
  owner: EmployeeRef
): PlanPermissions {
  const privileged = isPrivilegedRole(session.role);
  const isOwner = owner.id === session.uid;
  const isReportingManager = !isOwner && isManagerOf(session, callerName, owner);
  const canView = privileged || isOwner || isReportingManager;

  return {
    canView,
    canUpdateProgress: canView,
    canSignAsEmployee: privileged || isOwner,
    canSignAsManager: privileged || isReportingManager,
    canChangeStatus: privileged || isReportingManager,
    canAddReview: privileged || isReportingManager,
    canEditPlan: privileged,
  };
}
