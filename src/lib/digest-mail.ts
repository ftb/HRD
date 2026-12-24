/**
 * The text of the summary email (daily or weekly), built from the queued notifications of one person.
 */
import { appBaseUrl } from "@/lib/mail";
import { translations } from "@/lib/i18n";
import { isLanguageCode } from "@/lib/languages";
import { notificationText, type NotificationParams } from "@/lib/notifications-text";
import type { NotificationKind } from "@/lib/notification-rules";
import { DIGEST_MAX_ITEMS, type DigestKind } from "@/lib/digest-rules";

/** Reads the JSON `params` stored with a notification; anything missing or malformed becomes empty params instead of an error. */
function parseParams(text: string | null): NotificationParams {
  try {
    const v = text ? JSON.parse(text) : null;
    return v && typeof v === "object" ? (v as NotificationParams) : { planTitle: "" };
  } catch {
    return { planTitle: "" };
  }
}

/**
 * A queued notification with the data of the person who receives it, as sendDigest (digest.ts) reads it. `readAt` is set when
 * the person has already read it in the app.
 */
export interface QueuedRow {
  id: number;
  employeeId: number;
  kind: string;
  planId: number | null;
  params: string | null;
  readAt: Date | null;
  name: string;
  email: string;
  preferredLanguage: string;
}

/** The email for one person: the newest notifications first, at most DIGEST_MAX_ITEMS, each with the link to its plan. */
export function digestMail(kind: DigestKind, person: { name: string; email: string; preferredLanguage: string }, rows: QueuedRow[]) {
  const language = isLanguageCode(person.preferredLanguage) ? person.preferredLanguage : "en";
  const t = translations[language];
  const formatDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(language, { timeZone: "UTC" });
  const base = appBaseUrl();
  const shown = rows.slice(0, DIGEST_MAX_ITEMS);
  const lines = shown.map((r) => {
    const text = notificationText(r.kind as NotificationKind, parseParams(r.params), language, formatDate);
    return `• ${text}${r.planId ? `\n  ${base}/?plan=${r.planId}` : ""}`;
  });
  if (rows.length > shown.length) lines.push(t.notifDigestMore.replace("{n}", String(rows.length - shown.length)));
  const subject = (kind === "daily" ? t.notifDigestSubjectDaily : t.notifDigestSubjectWeekly).replace("{n}", String(rows.length));
  return {
    to: person.email,
    subject,
    text: `${t.notifMailHello.replace("{name}", person.name)}\n\n${t.notifDigestIntro}\n\n${lines.join("\n")}\n\n${t.notifMailOpen} ${base}/\n\n${t.notifMailFooter}`,
  };
}
