import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";
import { auditFromRequest } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { sendDigest } from "@/lib/digest";

/**
 * POST { kind: "daily" | "weekly" }: sends that summary now to everyone who chose it and has something unread,
 * instead of waiting for the hour set in the administration. What was sent is not sent again.
 * Administrators and HR only.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdminOrHr(req))) {
      return NextResponse.json({ error: "Forbidden: Only Administrator and HR can send the summaries." }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    if (body?.kind !== "daily" && body?.kind !== "weekly") {
      return NextResponse.json({ error: 'kind must be "daily" or "weekly"' }, { status: 400 });
    }
    const result = await sendDigest(body.kind);
    await auditFromRequest(req, "notifications.digest", "notification", 0, { kind: body.kind, ...result });
    return NextResponse.json(result);
  } catch (error) {
    logger.error("Error sending the notification summary", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
