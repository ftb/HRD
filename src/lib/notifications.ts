import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { developmentPlans, employees, notifications, planReviews, systemSettings } from "@/db/schema";
import { logger } from "@/lib/logger";
import { appBaseUrl, sendMail } from "@/lib/mail";
import { translations } from "@/lib/i18n";
import { notificationText, type NotificationParams } from "@/lib/notifications-text";
import { isLanguageCode } from "@/lib/languages";
import {
  CHECKIN_DAYS,
  DUE_SOON_DAYS,
  checkinLate,
  clampSetting,
  dueKind,
  type NotificationKind,
} from "@/lib/notification-rules";
import { todayIso } from "@/lib/plan-lateness";
import { enqueueEventsInBackground } from "@/lib/webhook-delivery";
import { sendTeamsAlert, teamsConfig } from "@/lib/teams-graph";

/**
 * Notifications about development plans: in the app (always), by email (unless the person switched it off) and, when the
 * Microsoft Teams integration is set up, as an alert in Teams (unless the person switched it off).
 *  - Events (a plan is created, signed, started) call notify() right away.
 *  - Dates (end date near or passed, check-in late) are found by scanPlans(), run every few hours.
 * Each notification has a key; (person, key) is unique, so the same thing is never notified twice, whichever
 * instance or run notices it first. That is also what makes a scan safe to repeat.
 */

/**
 * A notification to create. `dedupeKey` is unique per person: the same key is never notified twice.
 */
export interface NewNotification {
  employeeId: number;
  kind: NotificationKind;
  planId: number;
  dedupeKey: string;
  params: NotificationParams;
}

type Person = {
  id: number;
  name: string;
  email: string;
  preferredLanguage: string;
  notifyEmail: boolean;
  notifyEmailMode: string;
  notifyTeams: boolean;
  scimExternalId: string | null;
};

function mailFor(person: Person, n: NewNotification) {
  const language = isLanguageCode(person.preferredLanguage) ? person.preferredLanguage : "en";
  const t = translations[language];
  const formatDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(language, { timeZone: "UTC" });
  const text = notificationText(n.kind, n.params, language, formatDate);
  const link = `${appBaseUrl()}/?plan=${n.planId}`;
  return {
    to: person.email,
    subject: text,
    text: `${t.notifMailHello.replace("{name}", person.name)}\n\n${text}\n\n${t.notifMailOpen} ${link}\n\n${t.notifMailFooter}`,
  };
}

/**
 * Sends the Teams alert of a notification that was just created. Null when the integration is off (nothing was tried),
 * `skipped` when the person switched it off, else `sent` or `failed` (the reason is in the log). Never throws.
 */
async function deliverTeams(person: Person, n: NewNotification): Promise<"sent" | "failed" | "skipped" | null> {
  const cfg = teamsConfig();
  if (!cfg) return null;
  if (!person.notifyTeams) return "skipped";
  try {
    const language = isLanguageCode(person.preferredLanguage) ? person.preferredLanguage : "en";
    const formatDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(language, { timeZone: "UTC" });
    const text = notificationText(n.kind, n.params, language, formatDate);
    // The Entra object id (SCIM externalId) when known, else the work email as user principal name.
    const result = await sendTeamsAlert(cfg, person.scimExternalId || person.email, { text, preview: n.params.planTitle });
    if (!result.ok) logger.warn("Teams alert not sent", { kind: n.kind, planId: n.planId, reason: result.error });
    return result.ok ? "sent" : "failed";
  } catch (err) {
    logger.error("Teams alert failed", err, { kind: n.kind, planId: n.planId });
    return "failed";
  }
}

/** Sends the email copy and the Teams alert of a notification that was just created, and records what happened. Never throws. */
async function deliver(person: Person, id: number, n: NewNotification): Promise<void> {
  const teams = deliverTeams(person, n);
  let status: "sent" | "failed" | "skipped" | "queued" = "skipped";
  if (person.notifyEmail && person.notifyEmailMode !== "immediate") {
    status = "queued"; // waits for the next summary (sendDigest)
  } else if (person.notifyEmail) {
    try {
      await sendMail(mailFor(person, n));
      status = "sent";
    } catch (err) {
      status = "failed";
      logger.error("Notification email not sent", err, { kind: n.kind, planId: n.planId });
    }
  }
  const teamsStatus = await teams;
  try {
    await db.update(notifications).set({ emailStatus: status, teamsStatus }).where(eq(notifications.id, id));
  } catch (err) {
    logger.error("Could not record the email status of a notification", err);
  }
}

async function loadPeople(ids: number[]): Promise<Map<number, Person>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: employees.id,
      name: employees.name,
      email: employees.email,
      preferredLanguage: employees.preferredLanguage,
      notifyEmail: employees.notifyEmail,
      notifyEmailMode: employees.notifyEmailMode,
      notifyTeams: employees.notifyTeams,
      scimExternalId: employees.scimExternalId,
    })
    .from(employees)
    .where(and(inArray(employees.id, [...new Set(ids)]), isNull(employees.deactivatedAt)));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Creates the notifications that do not exist yet and sends their emails. Returns how many were new. */
export async function notify(items: NewNotification[]): Promise<number> {
  if (items.length === 0) return 0;
  const people = await loadPeople(items.map((i) => i.employeeId));
  let created = 0;
  const createdItems: NewNotification[] = [];
  const emails: Promise<void>[] = [];
  for (const item of items) {
    const person = people.get(item.employeeId); // a deactivated person gets nothing
    if (!person) continue;
    const [res] = await db
      .insert(notifications)
      .ignore()
      .values({
        employeeId: item.employeeId,
        kind: item.kind,
        planId: item.planId,
        dedupeKey: item.dedupeKey,
        params: JSON.stringify(item.params),
      });
    if (res.affectedRows === 0) continue; // already notified
    created += 1;
    createdItems.push(item);
    const [row] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.employeeId, item.employeeId), eq(notifications.dedupeKey, item.dedupeKey)));
    if (row) emails.push(deliver(person, row.id, item));
    if (emails.length >= 10) await Promise.all(emails.splice(0));
  }
  await Promise.all(emails);
  // Outgoing webhooks hear about the same events (once per event, not once per person notified).
  enqueueEventsInBackground(createdItems);
  return created;
}

/** For an event in a request: never slows the answer down and never makes it fail. */
export function notifyInBackground(items: NewNotification[]): void {
  void notify(items).catch((err) => logger.error("Could not create notifications", err));
}

/** Employee and manager of a plan (the manager is absent when the person has none, or is deactivated). */
export async function planParties(planId: number) {
  const [plan] = await db
    .select({ id: developmentPlans.id, title: developmentPlans.title, employeeId: developmentPlans.employeeId })
    .from(developmentPlans)
    .where(eq(developmentPlans.id, planId));
  if (!plan) return null;
  const [emp] = await db.select({ name: employees.name, managerId: employees.managerId }).from(employees).where(eq(employees.id, plan.employeeId));
  const managerId = emp?.managerId && emp.managerId !== plan.employeeId ? emp.managerId : null;
  const names = await db
    .select({ id: employees.id, name: employees.name })
    .from(employees)
    .where(inArray(employees.id, managerId ? [plan.employeeId, managerId] : [plan.employeeId]));
  const nameOf = (id: number | null) => names.find((n) => n.id === id)?.name ?? "";
  return { plan, employeeId: plan.employeeId, managerId, employeeName: nameOf(plan.employeeId), managerName: nameOf(managerId) };
}

/**
 * An event in the life of a plan that calls for a notification.
 */
export type PlanEvent =
  | { type: "created" } // the plan exists as a draft: both must sign
  | { type: "signed"; by: "employee" | "manager"; otherAlreadySigned: boolean } // one signature came in
  | { type: "started" }; // both signatures are in

/** The notifications an event in the life of a plan calls for (signatures, start). Runs in the background. */
export function notifyPlanEvent(planId: number, event: PlanEvent): void {
  void (async () => {
    const parties = await planParties(planId);
    if (!parties) return;
    const { plan, employeeId, managerId, employeeName, managerName } = parties;
    const base = { planId, params: { planTitle: plan.title } };
    const items: NewNotification[] = [];
    if (event.type === "created") {
      for (const id of [employeeId, managerId]) {
        if (id) items.push({ ...base, employeeId: id, kind: "sign_requested", dedupeKey: `sign_requested:${planId}` });
      }
    } else if (event.type === "signed") {
      // Whoever signed first tells the other that their signature is missing; the second signature starts the plan instead.
      const other = event.by === "employee" ? managerId : employeeId;
      if (other && !event.otherAlreadySigned) {
        items.push({
          ...base,
          employeeId: other,
          kind: "sign_waiting",
          dedupeKey: `sign_waiting:${planId}`,
          params: { planTitle: plan.title, otherName: event.by === "employee" ? employeeName : managerName },
        });
      }
    } else {
      for (const id of [employeeId, managerId]) {
        if (id) items.push({ ...base, employeeId: id, kind: "plan_started", dedupeKey: `plan_started:${planId}` });
      }
    }
    await notify(items);
  })().catch((err) => logger.error("Could not create notifications for a plan event", err, { planId, event: event.type }));
}

// ---------------------------------------------------------------------------------------------
// The scan for dates

/**
 * The thresholds of the date scan, in days, as configured in the system settings and clamped to their limits.
 */
export interface NotificationSettings {
  dueSoonDays: number;
  checkInDays: number;
}

/**
 * Reads the date-scan thresholds from the system settings (the defaults when unset or out of range).
 */
export async function loadNotificationSettings(): Promise<NotificationSettings> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, [DUE_SOON_DAYS.key, CHECKIN_DAYS.key]));
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return {
    dueSoonDays: clampSetting(byKey.get(DUE_SOON_DAYS.key), DUE_SOON_DAYS),
    checkInDays: clampSetting(byKey.get(CHECKIN_DAYS.key), CHECKIN_DAYS),
  };
}

/**
 * Outcome of scanPlans: `skipped: "locked"` when another instance was scanning, else the plans examined and the notifications created.
 */
export interface ScanResult {
  skipped?: "locked";
  plans: number;
  created: number;
}

const LOCK_NAME = "hrd_notifications";

/** Finds the plans that need a reminder today and notifies the person and their manager. One instance at a time. */
export async function scanPlans(now: Date = new Date()): Promise<ScanResult> {
  const conn = await pool.getConnection();
  try {
    const [lock] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [LOCK_NAME]);
    if (Number((lock as { got: number | string }[])[0]?.got) !== 1) return { skipped: "locked", plans: 0, created: 0 };
    try {
      const today = todayIso(now);
      const settings = await loadNotificationSettings();

      const plans = await db
        .select({
          id: developmentPlans.id,
          title: developmentPlans.title,
          status: developmentPlans.status,
          startDate: developmentPlans.startDate,
          targetCompletionDate: developmentPlans.targetCompletionDate,
          createdAt: developmentPlans.createdAt,
          employeeId: developmentPlans.employeeId,
          managerId: employees.managerId,
        })
        .from(developmentPlans)
        .innerJoin(employees, eq(employees.id, developmentPlans.employeeId))
        .where(sql`${developmentPlans.status} NOT IN ('draft', 'completed')`);

      const lastReviews = await db
        .select({ planId: planReviews.planId, last: sql<string>`MAX(${planReviews.reviewDate})` })
        .from(planReviews)
        .groupBy(planReviews.planId);
      const lastByPlan = new Map(lastReviews.map((r) => [r.planId, r.last]));

      const items: NewNotification[] = [];
      for (const p of plans) {
        const recipients = [p.employeeId, ...(p.managerId && p.managerId !== p.employeeId ? [p.managerId] : [])];
        const plan = {
          status: p.status,
          startDate: p.startDate,
          targetCompletionDate: p.targetCompletionDate,
          createdOn: p.createdAt.toISOString().slice(0, 10),
          lastReviewDate: lastByPlan.get(p.id) ?? null,
        };
        const due = dueKind(plan, settings.dueSoonDays, today);
        if (due && p.targetCompletionDate) {
          const date = p.targetCompletionDate.slice(0, 10);
          for (const employeeId of recipients) {
            items.push({
              employeeId,
              kind: due,
              planId: p.id,
              dedupeKey: `${due}:${p.id}:${date}`,
              params: { planTitle: p.title, date },
            });
          }
        }
        const late = checkinLate(plan, settings.checkInDays, today);
        if (late) {
          for (const employeeId of recipients) {
            items.push({
              employeeId,
              kind: "checkin_late",
              planId: p.id,
              dedupeKey: `checkin_late:${p.id}:${late.since}:${late.round}`,
              params: { planTitle: p.title, days: late.days },
            });
          }
        }
      }
      return { plans: plans.length, created: await notify(items) };
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }
}

// ---------------------------------------------------------------------------------------------
// Scheduling: every three hours, started from src/instrumentation.ts. The first run is spread out at random so that
// instances started together do not all hit the database in the same second.

const g = globalThis as typeof globalThis & { __hrdNotifier?: boolean };

/**
 * Starts the periodic scan (every three hours, once per process). The first run is delayed by 4 to 10 minutes at random so instances started together do not hit the database at once.
 */
export function startNotifier(): void {
  if (g.__hrdNotifier) return;
  g.__hrdNotifier = true;
  const run = async () => {
    try {
      const r = await scanPlans();
      if (r.created > 0) logger.info("Plan notifications created", { plans: r.plans, created: r.created });
    } catch (err) {
      logger.error("Plan notification scan failed (it runs again later)", err);
    }
  };
  const firstIn = 4 * 60 * 1000 + Math.floor(Math.random() * 6 * 60 * 1000);
  setTimeout(() => {
    void run();
    setInterval(() => void run(), 3 * 60 * 60 * 1000).unref?.();
  }, firstIn).unref?.();
}
