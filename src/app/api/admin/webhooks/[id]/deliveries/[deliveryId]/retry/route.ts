import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { webhookDeliveries } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { deliverDue } from "@/lib/webhook-delivery";

/**
 * POST /api/admin/webhooks/{id}/deliveries/{deliveryId}/retry — puts a failed delivery back in the queue with a fresh set of attempts.
 *
 * Access: administrators (requireAdministrator).
 * Effects: only a delivery with status `failed` is requeued (and tried at once); audit `webhook.retry`.
 * Returns: 200, `{ success: true }`.
 * Errors: 401; 403; 404 no such delivery of this webhook; 409 the delivery did not fail (nothing to retry); 500.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string; deliveryId: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const p = await context.params;
    const id = /^\d+$/.test(p.id) ? parseInt(p.id, 10) : NaN;
    const deliveryId = /^\d+$/.test(p.deliveryId) ? parseInt(p.deliveryId, 10) : NaN;
    if (!Number.isInteger(id) || !Number.isInteger(deliveryId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [row] = await db
      .select({ status: webhookDeliveries.status })
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.webhookId, id)));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [res] = await db
      .update(webhookDeliveries)
      .set({ status: "pending", attempts: 0, nextAttemptAt: Date.now() })
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.status, "failed")));
    if (res.affectedRows === 0) return NextResponse.json({ error: "The delivery did not fail" }, { status: 409 });
    await recordAudit(auth.session, "webhook.retry", "webhook", id, { deliveryId });
    void deliverDue().catch((err) => logger.error("Webhook delivery failed", err));
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Error retrying a webhook delivery", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
