import { NextRequest, NextResponse } from "next/server";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { appBaseUrl } from "@/lib/mail";
import { teamsAppPackage, teamsConfig } from "@/lib/teams-graph";

/**
 * GET /api/admin/teams/app-package — the Teams app package (a zip with manifest.json and two icons) to upload in the Teams admin center.
 * The manifest carries the id of the Entra registration (TEAMS_CLIENT_ID) and the public address of the app (APP_BASE_URL); nothing secret.
 *
 * Access: administrators (requireAdministrator).
 * Effects: audit `teams.package`.
 * Returns: 200, `application/zip`, as an attachment named `talentforge-teams-app.zip`.
 * Errors: 401; 403; 409 the integration is not set up (`code: not_configured`) or APP_BASE_URL is not set (`code: base_url_missing`); 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const cfg = teamsConfig();
    if (!cfg) return NextResponse.json({ error: "Teams is not set up", code: "not_configured" }, { status: 409 });
    let base: string;
    try {
      base = appBaseUrl();
      if (new URL(base).protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("not https");
    } catch {
      return NextResponse.json({ error: "APP_BASE_URL must be set to the public https address of the app", code: "base_url_missing" }, { status: 409 });
    }
    const zip = teamsAppPackage(cfg, base);
    await recordAudit(auth.session, "teams.package", "teams", null, {});
    return new NextResponse(Buffer.from(zip), {
      status: 200,
      headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="talentforge-teams-app.zip"', "cache-control": "no-store" },
    });
  } catch (error: unknown) {
    logger.error("Error building the Teams app package", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
