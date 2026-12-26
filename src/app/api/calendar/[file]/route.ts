import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { calendarFeeds } from "@/db/schema";
import { calendarText, hashCalendarToken, tokenFromFile } from "@/lib/calendar-feed";
import { getClientIp } from "@/lib/client-ip";
import { CAL_IP_POLICY, lockRemainingSecondsFor, registerEventFor } from "@/lib/login-throttle";
import { logger } from "@/lib/logger";
import { appBaseUrl } from "@/lib/mail";

const HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" };

/**
 * GET /api/calendar/{secret}.ics — the personal calendar of the person the link was made for, as iCalendar. For Outlook and other
 * calendar apps, which fetch it by themselves: the secret in the link is the only credential (no session, no cookie).
 *
 * Access: whoever has the link. A wrong, removed or replaced link answers 404 (always the same answer) and counts against
 * the IP address: 20 wrong links in an hour lock it for an hour (429, `Retry-After`).
 * Effects: notes the time of the fetch (at most once a minute).
 * Returns: 200, `text/calendar`: the end dates of the person's plans and goals, their 1:1 meetings and, for a manager, the end
 * dates of their reports' plans. No notes, evaluations or other data.
 * Errors: 404; 429; 500.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ file: string }> }) {
  try {
    const ip = getClientIp(req.headers);
    if (ip) {
      const wait = await lockRemainingSecondsFor("cal-ip", ip);
      if (wait > 0) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { ...HEADERS, "retry-after": String(wait) } });
    }
    const token = tokenFromFile((await context.params).file);
    const [feed] = token ? await db.select().from(calendarFeeds).where(eq(calendarFeeds.tokenHash, hashCalendarToken(token))) : [];
    const notFound = async () => {
      if (ip) await registerEventFor("cal-ip", ip, CAL_IP_POLICY);
      return NextResponse.json({ error: "Not found" }, { status: 404, headers: HEADERS });
    };
    if (!feed) return notFound();

    let base: string | null = null;
    try {
      base = appBaseUrl();
    } catch {
      base = null; // APP_BASE_URL not set: the events have no link
    }
    const now = Date.now();
    const text = await calendarText(feed.employeeId, now, base);
    if (text === null) return notFound();
    await db
      .update(calendarFeeds)
      .set({ lastFetchedAt: now })
      .where(and(eq(calendarFeeds.id, feed.id), or(isNull(calendarFeeds.lastFetchedAt), lt(calendarFeeds.lastFetchedAt, now - 60_000))));
    return new NextResponse(text, { status: 200, headers: { ...HEADERS, "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="talentforge.ics"' } });
  } catch (error: unknown) {
    logger.error("Error building a calendar feed", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500, headers: HEADERS });
  }
}
