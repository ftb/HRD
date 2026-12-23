import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdministrator } from "@/lib/auth-check";
import { auditFromRequest } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { scanPlans } from "@/lib/notifications";

/**
 * POST: runs the plan reminders now (end date near or passed, check-in late) instead of waiting for the next
 * run (every three hours). Safe to repeat: what was notified before is not notified again.
 * Administrators only.
 *
 * Access: administrators (isAuthorizedAdministrator). Body: none.
 * Effects: audit "notifications.scan".
 * Returns: 200 { plans, created, ... } as returned by scanPlans().
 * Errors: 403 for anyone else (a missing session is a 403 too); 500.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdministrator(req))) {
      return NextResponse.json({ error: "Forbidden: Only administrators can run the reminders." }, { status: 403 });
    }
    const result = await scanPlans();
    await auditFromRequest(req, "notifications.scan", "notification", 0, { plans: result.plans, created: result.created });
    return NextResponse.json(result);
  } catch (error) {
    logger.error("Error running the plan reminders", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
