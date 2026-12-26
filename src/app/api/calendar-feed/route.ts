import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarFeeds } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { generateCalendarToken, hashCalendarToken } from "@/lib/calendar-feed";
import { logger } from "@/lib/logger";
import { appBaseUrl } from "@/lib/mail";

/**
 * GET /api/calendar-feed — whether the signed-in person has a calendar link (never the link itself: it cannot be read back).
 *
 * Access: any signed-in user, for themselves.
 * Returns: 200, `{ exists, createdAt, lastFetchedAt }` (epoch ms, null when there is no link or it was never fetched).
 * Errors: 401; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const [feed] = await db.select().from(calendarFeeds).where(eq(calendarFeeds.employeeId, auth.session.uid));
    return NextResponse.json({ exists: Boolean(feed), createdAt: feed?.createdAt.getTime() ?? null, lastFetchedAt: feed?.lastFetchedAt ?? null }, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error reading the calendar link", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/calendar-feed — makes the calendar link of the signed-in person, or a new one that replaces the old (which stops working at once).
 *
 * Access: any signed-in user, for themselves.
 * Effects: stores the SHA-256 of a new random secret; audit `calendar_feed.create` (no secret).
 * Returns: 201, `{ url, webcalUrl, createdAt }`: the link, shown only this once, and the same with `webcal://` (opens the calendar app).
 * Errors: 401; 409 `base_url_missing` (APP_BASE_URL is not set, so the link cannot be built); 500.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    let base: string;
    try {
      base = appBaseUrl();
    } catch {
      return NextResponse.json({ error: "APP_BASE_URL is not set", code: "base_url_missing" }, { status: 409 });
    }
    const token = generateCalendarToken();
    await db
      .insert(calendarFeeds)
      .values({ employeeId: auth.session.uid, tokenHash: hashCalendarToken(token) })
      .onDuplicateKeyUpdate({ set: { tokenHash: hashCalendarToken(token), lastFetchedAt: null, createdAt: new Date() } });
    const [feed] = await db.select().from(calendarFeeds).where(eq(calendarFeeds.employeeId, auth.session.uid));
    const url = `${base}/api/calendar/${token}.ics`;
    await recordAudit(auth.session, "calendar_feed.create", "calendar_feed", feed.id, {});
    return NextResponse.json({ url, webcalUrl: url.replace(/^https?:/, "webcal:"), createdAt: feed.createdAt.getTime() }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error making a calendar link", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/calendar-feed — removes the calendar link of the signed-in person: it stops working at once.
 *
 * Access: any signed-in user, for themselves.
 * Effects: deletes the row; audit `calendar_feed.revoke` when there was one.
 * Returns: 200, `{ success: true }` (also when there was no link).
 * Errors: 401; 500.
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const [res] = await db.delete(calendarFeeds).where(eq(calendarFeeds.employeeId, auth.session.uid));
    if (res.affectedRows > 0) await recordAudit(auth.session, "calendar_feed.revoke", "calendar_feed", null, {});
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Error removing a calendar link", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
