import { createHmac, randomBytes } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import type { NotificationKind } from "@/lib/notification-rules";
import type { TranslationDictionary } from "@/lib/i18n";

/**
 * Outgoing webhooks, the pure part (no database, no network): the events, the body and its signature, the card for a
 * Microsoft Teams channel, the rules for a new webhook, the retry schedule and the check of destination addresses.
 * The queue and the delivery are in webhook-delivery.ts.
 */

/** The events a webhook can subscribe to: the moments of a development plan that also produce an in-app notification. */
export const WEBHOOK_EVENTS = [
  "plan.sign_requested",
  "plan.sign_waiting",
  "plan.started",
  "plan.due_soon",
  "plan.overdue",
  "plan.checkin_late",
] as const;
/** One of WEBHOOK_EVENTS. */
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
/** Type guard: the value is one of WEBHOOK_EVENTS. */
export const isWebhookEvent = (v: unknown): v is WebhookEvent => typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);

/** The event type of a notification kind (the notification kinds and the events are the same moments). */
export const EVENT_OF_KIND: Record<NotificationKind, WebhookEvent> = {
  sign_requested: "plan.sign_requested",
  sign_waiting: "plan.sign_waiting",
  plan_started: "plan.started",
  plan_due_soon: "plan.due_soon",
  plan_overdue: "plan.overdue",
  checkin_late: "plan.checkin_late",
};

/** The kinds of destination: a receiver of signed JSON, or a Microsoft Teams channel. */
export const WEBHOOK_KINDS = ["generic", "teams"] as const;
/** One of WEBHOOK_KINDS. */
export type WebhookKind = (typeof WEBHOOK_KINDS)[number];

/** Longest webhook name and address accepted. */
export const MAX_WEBHOOK_NAME = 120;
/** Longest webhook address accepted, in characters. */
export const MAX_WEBHOOK_URL = 1000;

/** The JSON body of a delivery. `ping` is the event of the test button. */
export interface WebhookPayload {
  id: string;
  type: WebhookEvent | "ping";
  createdAt: string;
  data: {
    plan?: { id: number; title: string; status: string; targetCompletionDate: string | null };
    employee?: { id: number; name: string };
    date?: string;
    days?: number;
    otherName?: string;
  };
}

/** A new random id for an event (shown to the receiver as `id`, so it can ignore a delivery it already handled). */
export const newEventId = () => randomBytes(16).toString("hex");

/** `sha256=<hex>`: the HMAC-SHA256 of `<timestamp>.<body>` with the secret. The receiver recomputes it and compares. */
export function signBody(secret: string, timestamp: number, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/** A new signing secret: "whsec_" and 43 URL-safe characters (256 bits). */
export const generateWebhookSecret = () => "whsec_" + randomBytes(32).toString("base64url");

// ---------------------------------------------------------------------------------------------
// New webhooks

/** Why a new webhook is refused. */
export type WebhookProblem = "name_required" | "name_too_long" | "kind_invalid" | "url_invalid" | "url_insecure" | "events_required" | "event_invalid";

/** The messages of the problems (the API returns them with the `code`). */
export const WEBHOOK_PROBLEM_MESSAGES: Record<WebhookProblem, string> = {
  name_required: "A name is required",
  name_too_long: `The name is too long (at most ${MAX_WEBHOOK_NAME} characters)`,
  kind_invalid: `The kind must be one of: ${WEBHOOK_KINDS.join(", ")}`,
  url_invalid: "The address is not a valid URL",
  url_insecure: "The address must use https and must not contain a user name or password",
  events_required: "Choose at least one event",
  event_invalid: `Unknown event (known: ${WEBHOOK_EVENTS.join(", ")})`,
};

/** Whether destinations on private networks (and plain http) are allowed: WEBHOOK_ALLOW_PRIVATE_NETWORK=1, off by default. */
export const allowPrivateNetwork = (env: Record<string, string | undefined> = process.env) => env.WEBHOOK_ALLOW_PRIVATE_NETWORK === "1";

/** The fields of a new webhook, validated and cleaned. */
export interface NewWebhook {
  name: string;
  kind: WebhookKind;
  url: string;
  events: WebhookEvent[];
}

/** Checks the body of a new webhook: name, kind, https address (http only with WEBHOOK_ALLOW_PRIVATE_NETWORK) and events. */
export function checkNewWebhook(body: Record<string, unknown>, privateNetwork = allowPrivateNetwork()): NewWebhook | { problem: WebhookProblem } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { problem: "name_required" };
  if (name.length > MAX_WEBHOOK_NAME) return { problem: "name_too_long" };
  if (typeof body.kind !== "string" || !(WEBHOOK_KINDS as readonly string[]).includes(body.kind)) return { problem: "kind_invalid" };
  const kind = body.kind as WebhookKind;
  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl || rawUrl.length > MAX_WEBHOOK_URL) return { problem: "url_invalid" };
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { problem: "url_invalid" };
  }
  if (parsed.protocol !== "https:" && !(privateNetwork && parsed.protocol === "http:")) return { problem: "url_insecure" };
  if (parsed.username || parsed.password) return { problem: "url_insecure" };
  const events = checkEvents(body.events);
  if ("problem" in events) return events;
  return { name, kind, url: parsed.toString(), events: events.events };
}

/** Checks a list of events: not empty, all known, without repeats. */
export function checkEvents(value: unknown): { events: WebhookEvent[] } | { problem: "events_required" | "event_invalid" } {
  if (!Array.isArray(value) || value.length === 0) return { problem: "events_required" };
  if (!value.every(isWebhookEvent)) return { problem: "event_invalid" };
  return { events: [...new Set(value)] };
}

/** The events stored as a comma separated list, without anything that is not an event any more. */
export const parseEvents = (stored: string): WebhookEvent[] => stored.split(",").map((s) => s.trim()).filter(isWebhookEvent);

// ---------------------------------------------------------------------------------------------
// Retries

/** Attempts made before a delivery is given up (the first one and five retries). */
export const MAX_ATTEMPTS = 6;
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000];

/** Wait before the next attempt after `attempts` failed ones, or null when the attempts are used up. */
export function retryDelayMs(attempts: number): number | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  return RETRY_DELAYS_MS[Math.max(0, attempts - 1)] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Destination addresses

// An IPv6 address as its eight 16-bit groups, or null when it does not parse.
function ipv6Groups(ip: string): number[] | null {
  let text = ip.split("%")[0];
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const parts = dotted[1].split(".").map(Number);
    if (parts.some((p) => p > 255)) return null;
    text = text.slice(0, -dotted[1].length) + ((parts[0] << 8) | parts[1]).toString(16) + ":" + ((parts[2] << 8) | parts[3]).toString(16);
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (!groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

function blockedV4(a: number, b: number): boolean {
  return (
    a === 0 || // "this" network
    a === 10 || // private
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local, including the cloud metadata address
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved
  );
}

/**
 * Whether an address is one the server must not call: loopback, private, link-local (the cloud metadata service lives
 * there), carrier-grade NAT, multicast and reserved ranges, IPv4-mapped and NAT64 forms of those, and anything that is not an IP address.
 */
export function isBlockedAddress(ip: string): boolean {
  if (isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return blockedV4(a, b);
  }
  if (!isIPv6(ip)) return true;
  const g = ipv6Groups(ip);
  if (g === null) return true;
  if (g.slice(0, 6).every((x) => x === 0)) return true; // ::, ::1 and the old IPv4-compatible form
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return blockedV4(g[6] >> 8, g[6] & 0xff); // ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return true; // 64:ff9b::/96 NAT64
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  return false;
}

// ---------------------------------------------------------------------------------------------
// The card for a Teams channel

const EVENT_LABEL_KEYS: Record<WebhookEvent, keyof TranslationDictionary> = {
  "plan.sign_requested": "whEvent_sign_requested",
  "plan.sign_waiting": "whEvent_sign_waiting",
  "plan.started": "whEvent_started",
  "plan.due_soon": "whEvent_due_soon",
  "plan.overdue": "whEvent_overdue",
  "plan.checkin_late": "whEvent_checkin_late",
};

/** The name of an event in a language (the label of the checkbox, the title of the Teams card). */
export const eventLabel = (event: WebhookEvent, t: TranslationDictionary): string => t[EVENT_LABEL_KEYS[event]] as string;

/**
 * The message a Teams workflow ("When a Teams webhook request is received") posts in a channel: an Adaptive Card with the
 * event as title, the plan and the person as facts and, when the address of the app is known, a button that opens the plan.
 */
export function teamsMessage(payload: WebhookPayload, t: TranslationDictionary, formatDate: (iso: string) => string, planUrl: string | null) {
  const facts: { title: string; value: string }[] = [];
  const title = payload.type === "ping" ? t.whPingTitle : eventLabel(payload.type, t);
  if (payload.type === "ping") facts.push({ title: t.whCardMessage, value: t.whPingText });
  const { plan, employee, date, days, otherName } = payload.data;
  if (plan) facts.push({ title: t.whCardPlan, value: plan.title });
  if (employee) facts.push({ title: t.whCardPerson, value: employee.name });
  if (otherName) facts.push({ title: t.whCardSignedBy, value: otherName });
  if (date) facts.push({ title: t.whCardDate, value: formatDate(date) });
  if (days !== undefined) facts.push({ title: t.whCardDays, value: String(days) });
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            { type: "TextBlock", text: title, weight: "Bolder", size: "Medium", wrap: true },
            { type: "FactSet", facts },
          ],
          ...(planUrl && plan ? { actions: [{ type: "Action.OpenUrl", title: t.whCardOpen, url: planUrl }] } : {}),
        },
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// What the administration sees

/** A stored webhook as the list shows it. */
export interface WebhookRow {
  id: number;
  name: string;
  kind: string;
  url: string;
  events: string;
  active: boolean;
  createdByName: string | null;
  lastStatus: string | null;
  lastDeliveryAt: number | null;
  createdAt: Date;
}

/**
 * A webhook for the list. The address is never shown again after it was entered (for a Teams channel it is a credential):
 * only its host is, enough to recognise the destination. The signing secret is not part of it.
 */
export function webhookView(r: WebhookRow) {
  let host = "";
  try {
    host = new URL(r.url).host;
  } catch {
    host = "";
  }
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    host,
    events: parseEvents(r.events),
    active: r.active,
    createdByName: r.createdByName,
    lastStatus: r.lastStatus,
    lastDeliveryAt: r.lastDeliveryAt,
    createdAt: r.createdAt.getTime(),
  };
}
