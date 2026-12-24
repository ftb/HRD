import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireAdministrator } from "@/lib/auth-check";
import { buildSsoStatus } from "@/lib/sso-status";

/**
 * How people sign in and whether the identity provider (Entra ID) is keeping accounts in step through SCIM.
 * Read only; administrators only. It never returns a secret or a token, only whether they are set and how many.
 *
 * Access: administrators (requireAdministrator). Returns: 200 with the status (cache-control: no-store).
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    return NextResponse.json(await buildSsoStatus(), { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error reading the sign-in status", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
