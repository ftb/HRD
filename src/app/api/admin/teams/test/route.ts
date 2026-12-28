import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { translations } from "@/lib/i18n";
import { isLanguageCode } from "@/lib/languages";
import { sendTeamsAlert, teamsConfig } from "@/lib/teams-graph";

/**
 * POST /api/admin/teams/test — sends a test alert in Teams to the administrator who asks.
 *
 * Access: administrators (requireAdministrator).
 * Effects: one call to Microsoft Graph; audit `teams.test` (outcome only).
 * Returns: 200, `{ ok, error }`: whether Graph accepted the alert, and a short reason when it did not (a failure is still a 200: the test ran).
 * Errors: 401; 403; 409 the integration is not set up; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const cfg = teamsConfig();
    if (!cfg) return NextResponse.json({ error: "Teams is not set up", code: "not_configured" }, { status: 409 });
    const [me] = await db
      .select({ email: employees.email, scimExternalId: employees.scimExternalId, preferredLanguage: employees.preferredLanguage })
      .from(employees)
      .where(eq(employees.id, auth.session.uid));
    if (!me) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const t = translations[isLanguageCode(me.preferredLanguage) ? me.preferredLanguage : "en"];
    const result = await sendTeamsAlert(cfg, me.scimExternalId || me.email, { text: t.teamsTestText, preview: t.whPingTitle });
    await recordAudit(auth.session, "teams.test", "teams", null, { ok: result.ok });
    return NextResponse.json({ ok: result.ok, error: result.ok ? null : result.error }, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error testing the Teams alerts", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
