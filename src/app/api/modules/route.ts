import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { readModules } from "@/lib/modules-db";

/**
 * GET /api/modules — which optional modules (1:1 meetings, recognitions) are on, for the menus and pages.
 *
 * Access: any signed-in person (`requireSession`).
 * Returns: 200 with the object produced by `readModules()`.
 * Errors: 401 without a valid session, 403 `PASSWORD_CHANGE_REQUIRED` while a temporary password is in use, 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    return NextResponse.json(await readModules());
  } catch (error) {
    logger.error("Error reading the modules", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
