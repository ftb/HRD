import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { readModules } from "@/lib/modules-db";

/** Which optional modules are on, for the menus and pages. Any signed-in person. */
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
