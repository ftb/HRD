import { describe, expect, it } from "vitest";
import {
  EVENT_OF_KIND,
  MAX_ATTEMPTS,
  WEBHOOK_EVENTS,
  checkEvents,
  checkNewWebhook,
  generateWebhookSecret,
  isBlockedAddress,
  parseEvents,
  retryDelayMs,
  signBody,
  teamsMessage,
  webhookView,
  type WebhookPayload,
} from "@/lib/webhooks";
import { NOTIFICATION_KINDS } from "@/lib/notification-rules";
import { decryptWebhookSecret, encryptWebhookSecret } from "@/lib/webhook-secret";
import { translations } from "@/lib/i18n";

const ok = { name: "  Canale HR  ", kind: "teams", url: "https://prod-1.westeurope.logic.azure.com/workflows/abc?sig=x", events: ["plan.started", "plan.overdue"] };

describe("events", () => {
  it("has one event for each kind of notification", () => {
    expect(Object.keys(EVENT_OF_KIND).sort()).toEqual([...NOTIFICATION_KINDS].sort());
    expect(new Set(Object.values(EVENT_OF_KIND))).toEqual(new Set(WEBHOOK_EVENTS));
  });
  it("reads a stored list and drops what is not an event", () => {
    expect(parseEvents("plan.started, plan.gone,plan.overdue")).toEqual(["plan.started", "plan.overdue"]);
  });
  it("needs at least one known event, once each", () => {
    expect(checkEvents([])).toEqual({ problem: "events_required" });
    expect(checkEvents("plan.started")).toEqual({ problem: "events_required" });
    expect(checkEvents(["plan.started", "nope"])).toEqual({ problem: "event_invalid" });
    expect(checkEvents(["plan.started", "plan.started"])).toEqual({ events: ["plan.started"] });
  });
});

describe("signature", () => {
  it("is the HMAC-SHA256 of timestamp.body, as sha256=<hex>", () => {
    const sig = signBody("secret", 1700000000, '{"a":1}');
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(sig).toBe(signBody("secret", 1700000000, '{"a":1}'));
    expect(sig).not.toBe(signBody("secret", 1700000001, '{"a":1}'));
    expect(sig).not.toBe(signBody("other", 1700000000, '{"a":1}'));
    expect(sig).not.toBe(signBody("secret", 1700000000, '{"a":2}'));
  });
  it("matches a value computed independently", () => {
    // HMAC-SHA256 with key "key" of "1.x", computed with Python's hmac module
    expect(signBody("key", 1, "x")).toBe("sha256=fc4913c41a7bf793267e2a384f3261c9436ec2cd097bd745e7b0d99113f510ec");
  });
  it("makes a long random secret", () => {
    expect(generateWebhookSecret()).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(generateWebhookSecret()).not.toBe(generateWebhookSecret());
  });
});

describe("checkNewWebhook", () => {
  it("accepts a Teams webhook, trimming the name", () => {
    expect(checkNewWebhook(ok, false)).toMatchObject({ name: "Canale HR", kind: "teams", events: ["plan.started", "plan.overdue"] });
  });
  it("refuses a missing or long name and an unknown kind", () => {
    expect(checkNewWebhook({ ...ok, name: " " }, false)).toEqual({ problem: "name_required" });
    expect(checkNewWebhook({ ...ok, name: "x".repeat(121) }, false)).toEqual({ problem: "name_too_long" });
    expect(checkNewWebhook({ ...ok, kind: "slack" }, false)).toEqual({ problem: "kind_invalid" });
  });
  it("wants an https address without credentials", () => {
    expect(checkNewWebhook({ ...ok, url: "" }, false)).toEqual({ problem: "url_invalid" });
    expect(checkNewWebhook({ ...ok, url: "not a url" }, false)).toEqual({ problem: "url_invalid" });
    expect(checkNewWebhook({ ...ok, url: "http://example.com/hook" }, false)).toEqual({ problem: "url_insecure" });
    expect(checkNewWebhook({ ...ok, url: "ftp://example.com/hook" }, true)).toEqual({ problem: "url_insecure" });
    expect(checkNewWebhook({ ...ok, url: "javascript:alert(1)" }, true)).toEqual({ problem: "url_insecure" });
    expect(checkNewWebhook({ ...ok, url: "https://user:pw@example.com/hook" }, false)).toEqual({ problem: "url_insecure" });
    expect(checkNewWebhook({ ...ok, url: "https://example.com/" + "a".repeat(1000) }, false)).toEqual({ problem: "url_invalid" });
  });
  it("allows plain http only when private networks are allowed", () => {
    expect(checkNewWebhook({ ...ok, url: "http://127.0.0.1:9/hook" }, true)).toMatchObject({ url: "http://127.0.0.1:9/hook" });
  });
  it("needs events", () => {
    expect(checkNewWebhook({ ...ok, events: [] }, false)).toEqual({ problem: "events_required" });
    expect(checkNewWebhook({ ...ok, events: ["x"] }, false)).toEqual({ problem: "event_invalid" });
  });
});

describe("retries", () => {
  it("waits longer after each failure and gives up after six attempts", () => {
    expect(MAX_ATTEMPTS).toBe(6);
    const waits = [1, 2, 3, 4, 5].map((n) => retryDelayMs(n));
    expect(waits).toEqual([60_000, 300_000, 1_800_000, 7_200_000, 21_600_000]);
    expect(retryDelayMs(6)).toBeNull();
    expect(retryDelayMs(7)).toBeNull();
  });
});

describe("addresses the server must not call", () => {
  it.each([
    "127.0.0.1", "127.8.8.8", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2001:db8::1", "::127.0.0.1",
    "not an ip", "",
  ])("blocks %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });
  it.each(["8.8.8.8", "93.184.216.34", "172.15.0.1", "172.32.0.1", "100.63.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001::200e", "::ffff:8.8.8.8"])("allows %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });
});

describe("the Teams card", () => {
  const payload: WebhookPayload = {
    id: "e1",
    type: "plan.due_soon",
    createdAt: "2026-12-25T10:00:00.000Z",
    data: { plan: { id: 7, title: "Leadership", status: "in_progress", targetCompletionDate: "2027-01-05" }, employee: { id: 3, name: "Alex Rivera" }, date: "2027-01-05" },
  };
  const fmt = (iso: string) => iso;
  it("is an Adaptive Card message with the event as title and the facts, and a button when the address is known", () => {
    const m = teamsMessage(payload, translations.it, fmt, "https://hr.example.com/?plan=7");
    expect(m.type).toBe("message");
    const card = m.attachments[0].content as any;
    expect(m.attachments[0].contentType).toBe("application/vnd.microsoft.card.adaptive");
    expect(card.type).toBe("AdaptiveCard");
    expect(card.body[0].text).toBe("Piano in scadenza");
    expect(card.body[1].facts).toEqual([
      { title: "Piano", value: "Leadership" },
      { title: "Persona", value: "Alex Rivera" },
      { title: "Fine prevista", value: "2027-01-05" },
    ]);
    expect(card.actions).toEqual([{ type: "Action.OpenUrl", title: "Apri il piano", url: "https://hr.example.com/?plan=7" }]);
  });
  it("has no button without an address, and the ping has its own text", () => {
    expect((teamsMessage(payload, translations.en, fmt, null).attachments[0].content as any).actions).toBeUndefined();
    const ping = teamsMessage({ id: "p", type: "ping", createdAt: "", data: {} }, translations.en, fmt, null).attachments[0].content as any;
    expect(ping.body[0].text).toBe(translations.en.whPingTitle);
    expect(ping.actions).toBeUndefined();
  });
  it("has a title for every event in every language", () => {
    for (const lang of Object.values(translations)) for (const ev of WEBHOOK_EVENTS) {
      const m = teamsMessage({ ...payload, type: ev }, lang, fmt, null);
      expect((m.attachments[0].content as any).body[0].text.length).toBeGreaterThan(2);
    }
  });
});

describe("the list view", () => {
  it("shows the host only, never the address or the secret", () => {
    const v = webhookView({ id: 1, name: "n", kind: "teams", url: ok.url, events: "plan.started", active: true, createdByName: "A", lastStatus: null, lastDeliveryAt: null, createdAt: new Date(0) });
    expect(v.host).toBe("prod-1.westeurope.logic.azure.com");
    expect(JSON.stringify(v)).not.toContain("sig=x");
    expect(v.events).toEqual(["plan.started"]);
  });
});

describe("secret storage", () => {
  it("encrypts and decrypts, with a fresh iv each time", () => {
    const a = encryptWebhookSecret("whsec_abc");
    expect(a).not.toContain("whsec_abc");
    expect(decryptWebhookSecret(a)).toBe("whsec_abc");
    expect(encryptWebhookSecret("whsec_abc")).not.toBe(a);
  });
  it("refuses a manipulated or foreign value", () => {
    const [v, iv, tag, data] = encryptWebhookSecret("whsec_abc").split(".");
    expect(decryptWebhookSecret([v, iv, tag, data.slice(0, -2) + "AA"].join("."))).toBeNull();
    expect(decryptWebhookSecret("garbage")).toBeNull();
    expect(decryptWebhookSecret("")).toBeNull();
  });
  it("still opens a secret after the session secret was rotated (the old one is kept as previous)", () => {
    const keep = { s: process.env.SESSION_SECRET, p: process.env.SESSION_SECRET_PREVIOUS };
    try {
      const stored = encryptWebhookSecret("whsec_rot");
      const oldSecret = process.env.SESSION_SECRET!;
      process.env.SESSION_SECRET = "a-new-secret-a-new-secret-0123456789-abc";
      expect(decryptWebhookSecret(stored)).toBeNull();
      process.env.SESSION_SECRET_PREVIOUS = oldSecret;
      expect(decryptWebhookSecret(stored)).toBe("whsec_rot");
    } finally {
      process.env.SESSION_SECRET = keep.s;
      if (keep.p === undefined) delete process.env.SESSION_SECRET_PREVIOUS;
      else process.env.SESSION_SECRET_PREVIOUS = keep.p;
    }
  });
});
