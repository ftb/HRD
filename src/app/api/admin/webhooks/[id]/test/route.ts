import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { sendTest } from "@/lib/webhook-delivery";

/**
 * POST /api/admin/webhooks/{id}/test — sends a test message (`ping`) to the webhook now, whether it is paused or not.
 *
 * Access: administrators (requireAdministrator).
 * Effects: one call to the destination; the outcome becomes the webhook's last delivery; audit `webhook.test`.
 * Returns: 200, `{ ok, code, error }`: whether the destination answered 2xx, its HTTP status (null when it did not answer)
 * and a short reason when it failed. A failing destination is still a 200 here: the test ran.
 * Errors: 401; 403; 404; 500.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const raw = (await context.params).id;
    const id = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const result = await sendTest(row);
    await recordAudit(auth.session, "webhook.test", "webhook", id, { name: row.name, ok: result.ok, code: result.code });
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error testing a webhook", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
