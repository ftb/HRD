import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { webhookDeliveries, webhooks } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { logger } from "@/lib/logger";

/**
 * GET /api/admin/webhooks/{id}/deliveries — the latest 50 deliveries of a webhook (newest first), without their body.
 *
 * Access: administrators (requireAdministrator).
 * Returns: 200, `{ deliveries }`: `id`, `eventType`, `status` (pending, sent, failed), `attempts`, `lastCode` (HTTP status),
 * `lastError`, `nextAttemptAt` and `deliveredAt` (epoch ms), `createdAt`.
 * Errors: 401; 403; 404; 500.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const raw = (await context.params).id;
    const id = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [hook] = await db.select({ id: webhooks.id }).from(webhooks).where(eq(webhooks.id, id));
    if (!hook) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const rows = await db
      .select({
        id: webhookDeliveries.id,
        eventType: webhookDeliveries.eventType,
        status: webhookDeliveries.status,
        attempts: webhookDeliveries.attempts,
        lastCode: webhookDeliveries.lastCode,
        lastError: webhookDeliveries.lastError,
        nextAttemptAt: webhookDeliveries.nextAttemptAt,
        deliveredAt: webhookDeliveries.deliveredAt,
        createdAt: webhookDeliveries.createdAt,
      })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, id))
      .orderBy(desc(webhookDeliveries.id))
      .limit(50);
    return NextResponse.json({ deliveries: rows.map((r) => ({ ...r, createdAt: r.createdAt.getTime() })) }, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error listing webhook deliveries", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
