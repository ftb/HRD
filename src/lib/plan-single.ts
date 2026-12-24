import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { developmentPlans } from "@/db/schema";

/**
 * One plan in progress per person. Drafts, plans under review and closed plans do not count: a person can prepare
 * the next plan while the current one runs, but only one plan at a time can be "in progress".
 */
export const ANOTHER_PLAN_IN_PROGRESS_CODE = "plan_in_progress_exists";

/** The plan of this person that is in progress, other than `exceptPlanId` (null when there is none). */
export async function findOtherPlanInProgress(
  employeeId: number,
  exceptPlanId: number
): Promise<{ id: number; title: string } | null> {
  const [other] = await db
    .select({ id: developmentPlans.id, title: developmentPlans.title })
    .from(developmentPlans)
    .where(
      and(
        eq(developmentPlans.employeeId, employeeId),
        eq(developmentPlans.status, "in_progress"),
        ne(developmentPlans.id, exceptPlanId)
      )
    )
    .limit(1);
  return other ?? null;
}

/**
 * The error message for ANOTHER_PLAN_IN_PROGRESS_CODE, naming the plan already in progress.
 */
export function anotherPlanInProgressMessage(title: string): string {
  return `This person already has a plan in progress ("${title}"). Only one plan can be in progress at a time: complete it or put it under review first.`;
}
