import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { teamsConfig } from "@/lib/teams-graph";

/**
 * GET /api/admin/teams — the state of the personal alerts in Microsoft Teams.
 *
 * Access: administrators (requireAdministrator).
 * Returns: 200, `{ configured, tenantId, clientId, permission, sent, failed }`: whether TEAMS_TENANT_ID, TEAMS_CLIENT_ID and
 * TEAMS_CLIENT_SECRET are set (never the secret), the Graph permission the registration needs, and the alerts sent and failed in
 * the last 30 days.
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const cfg = teamsConfig();
    const [counts] = await db
      .select({
        sent: sql<number>`COALESCE(SUM(${notifications.teamsStatus} = 'sent'), 0)`,
        failed: sql<number>`COALESCE(SUM(${notifications.teamsStatus} = 'failed'), 0)`,
      })
      .from(notifications)
      .where(sql`${notifications.createdAt} >= ${new Date(Date.now() - 30 * 86400000)}`);
    return NextResponse.json(
      {
        configured: cfg !== null,
        tenantId: cfg?.tenantId ?? null,
        clientId: cfg?.clientId ?? null,
        permission: "TeamsActivity.Send",
        sent: Number(counts?.sent ?? 0),
        failed: Number(counts?.failed ?? 0),
      },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error: unknown) {
    logger.error("Error reading the Teams integration", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
