import { NextRequest, NextResponse } from "next/server";
import { isPrivilegedRole } from "@/lib/roles";
import { requireSession } from "@/lib/auth-check";
import { aiConfigFromEnv } from "@/lib/ai-config";
import { isAiEnabled } from "@/lib/ai-enabled";
import { logger } from "@/lib/logger";

/**
 * Whether the AI summaries are on, for the screens that show the button. Administrators and HR also get which
 * provider and model are configured (or what is missing). The key is never returned.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const [enabled, config] = [await isAiEnabled(), aiConfigFromEnv()];
    const body: Record<string, unknown> = { enabled, available: enabled && config.configured };
    if (isPrivilegedRole(auth.session.role)) {
      body.configured = config.configured;
      body.provider = config.provider;
      if (config.configured) body.model = config.model || null;
      else body.problem = config.problem;
    }
    return NextResponse.json(body);
  } catch (error) {
    logger.error("Error reading the AI status", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
