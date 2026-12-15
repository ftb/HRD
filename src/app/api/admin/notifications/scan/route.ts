import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";
import { auditFromRequest } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { scanPlans } from "@/lib/notifications";

/**
 * POST: runs the plan reminders now (end date near or passed, check-in late) instead of waiting for the next
 * run (every three hours). Safe to repeat: what was notified before is not notified again.
 * Administrators and HR only.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json({ error: "Forbidden: Only Administrator and HR can run the reminders." }, { status: 403 });
    }
    const result = await scanPlans();
    await auditFromRequest(req, "notifications.scan", "notification", 0, { plans: result.plans, created: result.created });
    return NextResponse.json(result);
  } catch (error) {
    logger.error("Error running the plan reminders", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
