import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { and, eq, inArray, lte } from "drizzle-orm";
import { db, pool } from "@/db";
import { developmentPlans, employees, webhookDeliveries, webhooks } from "@/db/schema";
import { logger } from "@/lib/logger";
import { appBaseUrl } from "@/lib/mail";
import { translations } from "@/lib/i18n";
import { loadLanguageSettings } from "@/lib/language-settings";
import { decryptWebhookSecret } from "@/lib/webhook-secret";
import type { NotificationKind } from "@/lib/notification-rules";
import type { NotificationParams } from "@/lib/notifications-text";
import {
  EVENT_OF_KIND,
  allowPrivateNetwork,
  isBlockedAddress,
  newEventId,
  parseEvents,
  retryDelayMs,
  signBody,
  teamsMessage,
  type WebhookPayload,
} from "@/lib/webhooks";

/**
 * Delivery of outgoing webhooks. An event is first written to `webhook_deliveries` (one row per webhook that subscribed),
 * then sent by deliverDue(): right after the event and every minute, one instance at a time (a MariaDB advisory lock).
 * A failed delivery is tried again after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours, then marked failed
 * (an administrator can retry it). Redirects are never followed and addresses on private networks are refused
 * (checked on the address the connection really uses, so a name that changes its answer cannot get around it).
 */

const LOCK_NAME = "hrd_webhooks";
const TIMEOUT_MS = 10_000;
const BATCH = 50;
const PARALLEL = 5;

/** What one attempt found: `code` is the HTTP status when the destination answered, `error` a short reason when it did not or refused. */
export interface AttemptResult {
  ok: boolean;
  code: number | null;
  error: string | null;
}

// A DNS lookup that refuses names resolving to an address the server must not call.
function safeLookup(privateNetwork: boolean) {
  return (hostname: string, options: dns.LookupOptions, callback: (err: Error | null, address: string | dns.LookupAddress[], family?: number) => void) => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, "", 0);
      const list = addresses as dns.LookupAddress[];
      if (!privateNetwork && list.some((a) => isBlockedAddress(a.address))) return callback(new Error("address not allowed"), "", 0);
      if (options.all) return callback(null, list);
      return callback(null, list[0].address, list[0].family);
    });
  };
}

// One POST, no redirects. Rejects with a short message (never the raw network error text, which can name internal hosts).
function post(url: URL, headers: Record<string, string>, body: string, privateNetwork: boolean): Promise<number> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !privateNetwork && isBlockedAddress(host)) return reject(new Error("address not allowed"));
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request(
      url,
      {
        method: "POST",
        headers: { ...headers, "content-length": String(Buffer.byteLength(body)) },
        timeout: TIMEOUT_MS,
        lookup: safeLookup(privateNetwork) as never,
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
        res.on("error", () => reject(new Error("connection lost")));
      }
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (err: NodeJS.ErrnoException) => {
      const known = ["timeout", "address not allowed"];
      reject(new Error(known.includes(err.message) ? err.message : err.code ? `connection failed (${err.code})` : "connection failed"));
    });
    req.end(body);
  });
}

type Hook = { id: number; kind: string; url: string; secretEnc: string | null };

/** Sends one payload to one webhook and says how it went. Never throws. */
export async function sendPayload(hook: Hook, payload: WebhookPayload): Promise<AttemptResult> {
  try {
    const privateNetwork = allowPrivateNetwork();
    const url = new URL(hook.url);
    if (url.protocol !== "https:" && !(privateNetwork && url.protocol === "http:")) return { ok: false, code: null, error: "address not allowed" };
    let body: string;
    const headers: Record<string, string> = { "content-type": "application/json", "user-agent": "TalentForge-Webhook/1" };
    if (hook.kind === "teams") {
      const { defaultLanguage } = await loadLanguageSettings();
      const formatDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(defaultLanguage, { timeZone: "UTC" });
      let planUrl: string | null = null;
      try {
        if (payload.data.plan) planUrl = `${appBaseUrl()}/?plan=${payload.data.plan.id}`;
      } catch {
        planUrl = null; // APP_BASE_URL not set: the card has no button
      }
      body = JSON.stringify(teamsMessage(payload, translations[defaultLanguage], formatDate, planUrl));
    } else {
      body = JSON.stringify(payload);
      const secret = hook.secretEnc ? decryptWebhookSecret(hook.secretEnc) : null;
      if (!secret) return { ok: false, code: null, error: "signing secret unreadable" };
      const timestamp = Math.floor(Date.now() / 1000);
      headers["x-hrd-event"] = payload.type;
      headers["x-hrd-delivery"] = payload.id;
      headers["x-hrd-timestamp"] = String(timestamp);
      headers["x-hrd-signature"] = signBody(secret, timestamp, body);
    }
    const code = await post(url, headers, body, privateNetwork);
    return code >= 200 && code < 300 ? { ok: true, code, error: null } : { ok: false, code, error: `HTTP ${code}` };
  } catch (err) {
    return { ok: false, code: null, error: err instanceof Error ? err.message.slice(0, 200) : "failed" };
  }
}

/** Sends a test message ("ping") to a webhook now, outside the queue, and records the outcome as the last delivery. */
export async function sendTest(hook: Hook): Promise<AttemptResult> {
  const result = await sendPayload(hook, { id: newEventId(), type: "ping", createdAt: new Date().toISOString(), data: {} });
  await db.update(webhooks).set({ lastStatus: result.ok ? "sent" : "failed", lastDeliveryAt: Date.now() }).where(eq(webhooks.id, hook.id));
  return result;
}

/** A notification that was just created, as far as the webhooks are concerned. */
export interface WebhookEventInput {
  kind: NotificationKind;
  planId: number;
  dedupeKey: string;
  params: NotificationParams;
}

/**
 * Queues the events for the active webhooks that subscribed to them, then starts a delivery run. The same event (same
 * `dedupeKey`) is queued once per webhook, however many people were notified of it. Returns how many deliveries were queued.
 */
export async function enqueueEvents(items: WebhookEventInput[]): Promise<number> {
  if (items.length === 0) return 0;
  const hooks = await db.select({ id: webhooks.id, events: webhooks.events }).from(webhooks).where(eq(webhooks.active, true));
  if (hooks.length === 0) return 0;
  const subscribed = hooks.map((h) => ({ id: h.id, events: new Set<string>(parseEvents(h.events)) }));

  const unique = [...new Map(items.map((i) => [i.dedupeKey, i])).values()];
  const planIds = [...new Set(unique.map((i) => i.planId))];
  const plans = await db
    .select({
      id: developmentPlans.id,
      title: developmentPlans.title,
      status: developmentPlans.status,
      targetCompletionDate: developmentPlans.targetCompletionDate,
      employeeId: developmentPlans.employeeId,
      employeeName: employees.name,
    })
    .from(developmentPlans)
    .innerJoin(employees, eq(employees.id, developmentPlans.employeeId))
    .where(inArray(developmentPlans.id, planIds));
  const planById = new Map(plans.map((p) => [p.id, p]));

  const rows: (typeof webhookDeliveries.$inferInsert)[] = [];
  const now = Date.now();
  for (const item of unique) {
    const plan = planById.get(item.planId);
    if (!plan) continue;
    const type = EVENT_OF_KIND[item.kind];
    const targets = subscribed.filter((h) => h.events.has(type));
    if (targets.length === 0) continue;
    const payload: WebhookPayload = {
      id: newEventId(),
      type,
      createdAt: new Date(now).toISOString(),
      data: {
        plan: { id: plan.id, title: plan.title, status: plan.status, targetCompletionDate: plan.targetCompletionDate ? plan.targetCompletionDate.slice(0, 10) : null },
        employee: { id: plan.employeeId, name: plan.employeeName },
        ...(item.params.date ? { date: item.params.date } : {}),
        ...(item.params.days !== undefined ? { days: item.params.days } : {}),
        ...(item.params.otherName ? { otherName: item.params.otherName } : {}),
      },
    };
    for (const h of targets) {
      rows.push({ webhookId: h.id, eventKey: item.dedupeKey, eventType: type, payload: JSON.stringify(payload), nextAttemptAt: now });
    }
  }
  if (rows.length === 0) return 0;
  let queued = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const [res] = await db.insert(webhookDeliveries).ignore().values(rows.slice(i, i + 200));
    queued += res.affectedRows;
  }
  if (queued > 0) void deliverDue().catch((err) => logger.error("Webhook delivery failed", err));
  return queued;
}

/** For the place where a notification is created: never slows it down and never makes it fail. */
export function enqueueEventsInBackground(items: WebhookEventInput[]): void {
  void enqueueEvents(items).catch((err) => logger.error("Could not queue webhook events", err));
}

/** What one delivery run did: `skipped: "locked"` when another instance was delivering. */
export interface DeliveryRun {
  skipped?: "locked";
  sent: number;
  failed: number;
}

/** Sends the deliveries that are due (up to 50 per run, 5 at a time), one instance at a time. `now` is for the tests. */
export async function deliverDue(now: number = Date.now()): Promise<DeliveryRun> {
  const conn = await pool.getConnection();
  try {
    const [lock] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [LOCK_NAME]);
    if (Number((lock as { got: number | string }[])[0]?.got) !== 1) return { skipped: "locked", sent: 0, failed: 0 };
    try {
      const due = await db
        .select({
          id: webhookDeliveries.id,
          webhookId: webhookDeliveries.webhookId,
          payload: webhookDeliveries.payload,
          attempts: webhookDeliveries.attempts,
          kind: webhooks.kind,
          url: webhooks.url,
          secretEnc: webhooks.secretEnc,
        })
        .from(webhookDeliveries)
        .innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.webhookId))
        .where(and(eq(webhookDeliveries.status, "pending"), lte(webhookDeliveries.nextAttemptAt, now), eq(webhooks.active, true)))
        .orderBy(webhookDeliveries.nextAttemptAt)
        .limit(BATCH);
      const run: DeliveryRun = { sent: 0, failed: 0 };
      for (let i = 0; i < due.length; i += PARALLEL) {
        await Promise.all(
          due.slice(i, i + PARALLEL).map(async (d) => {
            const result = await sendPayload(d, JSON.parse(d.payload) as WebhookPayload);
            const attempts = d.attempts + 1;
            const at = Date.now();
            if (result.ok) {
              run.sent += 1;
              await db.update(webhookDeliveries).set({ status: "sent", attempts, lastCode: result.code, lastError: null, deliveredAt: at }).where(eq(webhookDeliveries.id, d.id));
            } else {
              run.failed += 1;
              const delay = retryDelayMs(attempts);
              await db
                .update(webhookDeliveries)
                .set({ status: delay === null ? "failed" : "pending", attempts, lastCode: result.code, lastError: result.error, nextAttemptAt: delay === null ? at : at + delay })
                .where(eq(webhookDeliveries.id, d.id));
            }
            await db.update(webhooks).set({ lastStatus: result.ok ? "sent" : "failed", lastDeliveryAt: at }).where(eq(webhooks.id, d.webhookId));
          })
        );
      }
      return run;
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }
}

const g = globalThis as typeof globalThis & { __hrdWebhooks?: boolean };

/** Starts the delivery run every minute (once per process, first run after 30 to 90 seconds). Called from src/instrumentation.ts. */
export function startWebhookDelivery(): void {
  if (g.__hrdWebhooks) return;
  g.__hrdWebhooks = true;
  const run = async () => {
    try {
      const r = await deliverDue();
      if (r.sent + r.failed > 0) logger.info("Webhook deliveries", { sent: r.sent, failed: r.failed });
    } catch (err) {
      logger.error("Webhook delivery run failed (it runs again later)", err);
    }
  };
  setTimeout(() => {
    void run();
    setInterval(() => void run(), 60_000).unref();
  }, 30_000 + Math.floor(Math.random() * 60_000)).unref();
}
