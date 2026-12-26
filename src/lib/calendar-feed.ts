import { createHash, randomBytes } from "node:crypto";
import { and, eq, gte, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { developmentPlans, employees, oneToOneMeetings, planGoals } from "@/db/schema";
import { translations } from "@/lib/i18n";
import { isLanguageCode } from "@/lib/languages";
import { buildCalendar, isIsoDay, type CalendarEvent } from "@/lib/ical";

/**
 * The personal calendar of a person as an iCalendar feed that Outlook (or any calendar app) subscribes to. The link holds a
 * random secret instead of a session, because the calendar service fetches it by itself, without the person's browser;
 * only its SHA-256 is stored, and making a new link, or removing it, makes the old one stop working at once.
 * What the calendar holds: the end dates of the person's plans that are not completed, the dates of their goals that are not
 * done, their 1:1 meetings, and, for a manager, the end dates of the plans of their direct reports.
 */

/** Every link starts with this, so a leaked one is recognisable. */
export const CALENDAR_TOKEN_PREFIX = "cal_";
/** Days before today from which events are still shown (a deadline just missed is still worth seeing). */
export const CALENDAR_LOOKBACK_DAYS = 30;

/** A new random secret for a link: "cal_" and 43 URL-safe characters (256 bits). */
export const generateCalendarToken = () => CALENDAR_TOKEN_PREFIX + randomBytes(32).toString("base64url");

/** The SHA-256 of a secret, as stored. */
export const hashCalendarToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The secret in the last part of a link (`cal_<43 characters>.ics`), or null when it does not look like one. */
export function tokenFromFile(file: string): string | null {
  const m = /^(cal_[A-Za-z0-9_-]{43})\.ics$/.exec(file);
  return m ? m[1] : null;
}

const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : "");

/**
 * The events of a person's calendar, newest information from the database: `today` (YYYY-MM-DD) decides what is too old to show.
 * `baseUrl` (the public address of the app, or null) makes each event link to its plan.
 */
export async function calendarEvents(employeeId: number, today: string, baseUrl: string | null): Promise<{ name: string; events: CalendarEvent[] } | null> {
  const [me] = await db
    .select({ id: employees.id, name: employees.name, preferredLanguage: employees.preferredLanguage, managerId: employees.managerId })
    .from(employees)
    .where(and(eq(employees.id, employeeId), isNull(employees.deactivatedAt)));
  if (!me) return null;
  const t = translations[isLanguageCode(me.preferredLanguage) ? me.preferredLanguage : "en"];
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - CALENDAR_LOOKBACK_DAYS);
  const fromDay = from.toISOString().slice(0, 10);
  const link = (planId: number) => (baseUrl ? `${baseUrl}/?plan=${planId}` : undefined);

  const reports = await db
    .select({ id: employees.id, name: employees.name })
    .from(employees)
    .where(and(eq(employees.managerId, me.id), ne(employees.id, me.id), isNull(employees.deactivatedAt)));
  const reportName = new Map(reports.map((r) => [r.id, r.name]));
  const people = [me.id, ...reports.map((r) => r.id)];
  let managerName: string | null = null;
  if (me.managerId && me.managerId !== me.id) {
    const [m] = await db.select({ name: employees.name }).from(employees).where(and(eq(employees.id, me.managerId), isNull(employees.deactivatedAt)));
    managerName = m?.name ?? null;
  }

  const events: CalendarEvent[] = [];

  const plans = await db
    .select({ id: developmentPlans.id, employeeId: developmentPlans.employeeId, title: developmentPlans.title, end: developmentPlans.targetCompletionDate, updatedAt: developmentPlans.updatedAt })
    .from(developmentPlans)
    .where(and(inArray(developmentPlans.employeeId, people), ne(developmentPlans.status, "completed"), isNotNull(developmentPlans.targetCompletionDate)));
  for (const p of plans) {
    const date = day(p.end);
    if (!isIsoDay(date) || date < fromDay) continue;
    const own = p.employeeId === me.id;
    events.push({
      uid: `plan-${p.id}-end@talentforge`,
      date,
      summary: own ? t.calPlanEnd.replace("{plan}", p.title) : t.calPlanEndOf.replace("{name}", reportName.get(p.employeeId) ?? "").replace("{plan}", p.title),
      url: link(p.id),
      updatedAt: p.updatedAt.getTime(),
    });
  }

  const goals = await db
    .select({ id: planGoals.id, title: planGoals.title, target: planGoals.targetDate, planId: planGoals.planId, planTitle: developmentPlans.title, updatedAt: planGoals.updatedAt })
    .from(planGoals)
    .innerJoin(developmentPlans, eq(developmentPlans.id, planGoals.planId))
    .where(and(eq(developmentPlans.employeeId, me.id), ne(developmentPlans.status, "completed"), ne(planGoals.status, "completed"), isNotNull(planGoals.targetDate)));
  for (const g of goals) {
    const date = day(g.target);
    if (!isIsoDay(date) || date < fromDay) continue;
    events.push({
      uid: `goal-${g.id}@talentforge`,
      date,
      summary: t.calGoalDue.replace("{goal}", g.title),
      description: t.calGoalPlan.replace("{plan}", g.planTitle),
      url: link(g.planId),
      updatedAt: g.updatedAt.getTime(),
    });
  }

  const meetings = await db
    .select({ id: oneToOneMeetings.id, employeeId: oneToOneMeetings.employeeId, heldOn: oneToOneMeetings.heldOn, topic: oneToOneMeetings.topic, updatedAt: oneToOneMeetings.updatedAt })
    .from(oneToOneMeetings)
    .where(and(inArray(oneToOneMeetings.employeeId, people), gte(oneToOneMeetings.heldOn, fromDay)));
  for (const m of meetings) {
    if (!isIsoDay(m.heldOn)) continue;
    const other = m.employeeId === me.id ? managerName : (reportName.get(m.employeeId) ?? null);
    events.push({
      uid: `meeting-${m.id}@talentforge`,
      date: m.heldOn,
      summary: other ? t.calMeeting.replace("{name}", other).replace("{topic}", m.topic) : t.calMeetingPlain.replace("{topic}", m.topic),
      updatedAt: m.updatedAt.getTime(),
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
  return { name: t.calName, events };
}

/** The text of a person's calendar, or null when the person does not exist or is deactivated. */
export async function calendarText(employeeId: number, now: number, baseUrl: string | null): Promise<string | null> {
  const found = await calendarEvents(employeeId, new Date(now).toISOString().slice(0, 10), baseUrl);
  return found ? buildCalendar(found.events, { name: found.name, now }) : null;
}
