import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { MAX_WEBHOOK_NAME, WEBHOOK_PROBLEM_MESSAGES, checkEvents, webhookView } from "@/lib/webhooks";

const idOf = (raw: string) => (/^\d+$/.test(raw) ? parseInt(raw, 10) : NaN);

/**
 * PATCH /api/admin/webhooks/{id} — changes a webhook: pauses or resumes it (`active`), renames it (`name`) or changes its
 * `events`. The address and the kind cannot be changed (add a new webhook instead). A paused webhook receives nothing; what
 * was queued for it waits and is sent when it is resumed.
 *
 * Access: administrators (requireAdministrator).
 * Body: any of `active` (boolean), `name` (1 to 120 characters), `events` (a non-empty list of WEBHOOK_EVENTS).
 * Effects: audit `webhook.update` (the fields that changed).
 * Returns: 200, the webhook as in the list.
 * Errors: 400 (`code`: name_required, name_too_long, events_required, event_invalid, or "Invalid body"); 401; 403; 404; 500.
 */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const id = idOf((await context.params).id);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    const b = body as Record<string, unknown>;
    const set: Partial<typeof webhooks.$inferInsert> = {};
    if ("active" in b) {
      if (typeof b.active !== "boolean") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
      set.active = b.active;
    }
    if ("name" in b) {
      const name = typeof b.name === "string" ? b.name.trim() : "";
      if (!name) return NextResponse.json({ error: WEBHOOK_PROBLEM_MESSAGES.name_required, code: "name_required" }, { status: 400 });
      if (name.length > MAX_WEBHOOK_NAME) return NextResponse.json({ error: WEBHOOK_PROBLEM_MESSAGES.name_too_long, code: "name_too_long" }, { status: 400 });
      set.name = name;
    }
    if ("events" in b) {
      const events = checkEvents(b.events);
      if ("problem" in events) return NextResponse.json({ error: WEBHOOK_PROBLEM_MESSAGES[events.problem], code: events.problem }, { status: 400 });
      set.events = events.events.join(",");
    }
    if (Object.keys(set).length === 0) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

    await db.update(webhooks).set(set).where(eq(webhooks.id, id));
    const [updated] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    await recordAudit(auth.session, "webhook.update", "webhook", id, { name: updated.name, changed: Object.keys(set), ...(set.active !== undefined ? { active: set.active } : {}) });
    return NextResponse.json(webhookView(updated));
  } catch (error: unknown) {
    logger.error("Error changing a webhook", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/webhooks/{id} — deletes a webhook and its delivery log (what was still queued is not sent).
 *
 * Access: administrators (requireAdministrator).
 * Effects: audit `webhook.delete`.
 * Returns: 200, `{ success: true }`.
 * Errors: 401; 403; 404; 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const id = idOf((await context.params).id);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await db.delete(webhooks).where(eq(webhooks.id, id));
    await recordAudit(auth.session, "webhook.delete", "webhook", id, { name: row.name, kind: row.kind });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Error deleting a webhook", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
