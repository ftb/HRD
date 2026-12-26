import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, webhooks } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { WEBHOOK_EVENTS, WEBHOOK_PROBLEM_MESSAGES, checkNewWebhook, generateWebhookSecret, webhookView } from "@/lib/webhooks";
import { encryptWebhookSecret } from "@/lib/webhook-secret";

/**
 * GET /api/admin/webhooks — the outgoing webhooks (never their address beyond the host, nor their secret).
 *
 * Access: administrators (requireAdministrator).
 * Returns: 200, `{ webhooks, events }`: every webhook (newest first) with `kind`, `host`, `events`, `active` and its last
 * delivery (`lastStatus`, `lastDeliveryAt` epoch ms), and the events that exist.
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const rows = await db.select().from(webhooks).orderBy(desc(webhooks.id));
    return NextResponse.json({ webhooks: rows.map(webhookView), events: WEBHOOK_EVENTS }, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error listing webhooks", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/admin/webhooks — adds a webhook.
 *
 * Access: administrators (requireAdministrator).
 * Body: `name` (required, at most 120 characters), `kind` ("generic" or "teams"), `url` (https; plain http only when
 * WEBHOOK_ALLOW_PRIVATE_NETWORK=1), `events` (a non-empty list of WEBHOOK_EVENTS).
 * Effects: stores the webhook; a "generic" one gets a random signing secret, kept encrypted; audit `webhook.create` (name,
 * kind, host and events, never the address or the secret).
 * Returns: 201, the webhook as in the list; for a "generic" one also `secret`, shown this once.
 * Errors: 400 (`code`: name_required, name_too_long, kind_invalid, url_invalid, url_insecure, events_required, event_invalid); 401; 403; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    const checked = checkNewWebhook(body as Record<string, unknown>);
    if ("problem" in checked) return NextResponse.json({ error: WEBHOOK_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });

    const secret = checked.kind === "generic" ? generateWebhookSecret() : null;
    const [me] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, auth.session.uid));
    const [{ id }] = await db
      .insert(webhooks)
      .values({
        name: checked.name,
        kind: checked.kind,
        url: checked.url,
        secretEnc: secret ? encryptWebhookSecret(secret) : null,
        events: checked.events.join(","),
        createdBy: auth.session.uid,
        createdByName: me?.name ?? null,
      })
      .$returningId();
    const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    const view = webhookView(row);

    await recordAudit(auth.session, "webhook.create", "webhook", id, { name: view.name, kind: view.kind, host: view.host, events: view.events });
    return NextResponse.json({ ...view, ...(secret ? { secret } : {}) }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error creating a webhook", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
