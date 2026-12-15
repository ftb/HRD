import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications, developmentPlans } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";

/**
 * The notifications of the signed-in person (never anybody else's).
 *  - GET: the latest 30 and how many are unread.
 *  - PATCH { ids: number[] } or { all: true }: marks them as read.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const me = auth.session.uid;

    const rows = await db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        planId: notifications.planId,
        params: notifications.params,
        createdAt: notifications.createdAt,
        readAt: notifications.readAt,
        planExists: developmentPlans.id,
      })
      .from(notifications)
      .leftJoin(developmentPlans, eq(developmentPlans.id, notifications.planId))
      .where(eq(notifications.employeeId, me))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(30);
    const [{ unread }] = await db
      .select({ unread: sql<number>`COUNT(*)` })
      .from(notifications)
      .where(and(eq(notifications.employeeId, me), isNull(notifications.readAt)));

    return NextResponse.json({
      unreadCount: Number(unread),
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        planId: r.planExists ? r.planId : null,
        params: r.params ? JSON.parse(r.params) : {},
        createdAt: r.createdAt.toISOString(),
        read: r.readAt !== null,
      })),
    });
  } catch (error) {
    logger.error("Error reading notifications", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const me = auth.session.uid;
    const body = await req.json().catch(() => ({}));

    const own = eq(notifications.employeeId, me);
    if (body.all === true) {
      await db.update(notifications).set({ readAt: new Date() }).where(and(own, isNull(notifications.readAt)));
    } else if (Array.isArray(body.ids) && body.ids.length > 0 && body.ids.length <= 200 && body.ids.every((n: unknown) => Number.isInteger(n))) {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(own, isNull(notifications.readAt), inArray(notifications.id, body.ids as number[])));
    } else {
      return NextResponse.json({ error: "Send { all: true } or { ids: [...] }" }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error marking notifications as read", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
