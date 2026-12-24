import { translations } from "@/lib/i18n";
import { isLanguageCode } from "@/lib/languages";
import type { NotificationKind } from "@/lib/notification-rules";

/** The values a notification text can show: the plan, an optional date and number of days, and the other person (for the signatures). */
export interface NotificationParams {
  planTitle: string;
  date?: string;
  days?: number;
  otherName?: string;
}

/** The text of a notification in a language: {plan}, {date}, {days} and {name} are filled in. */
export function notificationText(
  kind: NotificationKind,
  params: NotificationParams,
  language: string,
  formatDate: (iso: string) => string
): string {
  const t = translations[isLanguageCode(language) ? language : "en"];
  const template = {
    sign_requested: t.notifSign_requested,
    sign_waiting: t.notifSign_waiting,
    plan_started: t.notifPlan_started,
    plan_due_soon: t.notifPlan_due_soon,
    plan_overdue: t.notifPlan_overdue,
    checkin_late: t.notifCheckin_late,
  }[kind];
  return template
    .replaceAll("{plan}", params.planTitle)
    .replaceAll("{date}", params.date ? formatDate(params.date) : "")
    .replaceAll("{days}", String(params.days ?? ""))
    .replaceAll("{name}", params.otherName ?? "");
}
