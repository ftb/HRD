import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { teamsConfig } from "@/lib/teams-graph";

/**
 * GET /api/teams/status — whether the alerts in Microsoft Teams are set up, so the profile shows the switch only when it does something.
 *
 * Access: any signed-in user.
 * Returns: 200, `{ available }`.
 * Errors: 401; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    return NextResponse.json({ available: teamsConfig() !== null });
  } catch (error: unknown) {
    logger.error("Error reading the Teams status", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
