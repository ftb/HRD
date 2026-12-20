import { NextRequest, NextResponse } from "next/server";
import { isPrivilegedRole } from "@/lib/roles";
import { and, count, desc, eq, gte, isNull, lt, or, SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { employees, recognitions } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { getEmployeeRef, isManagerOf } from "@/lib/employee-fields";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";
import { DAILY_LIMIT, RECOGNITION_PROBLEM_MESSAGES, canDeleteRecognition, checkRecognition } from "@/lib/recognitions";

const recipient = alias(employees, "recipient");
const giver = alias(employees, "giver");

/**
 * Recognitions, newest first. ?scope=board (public ones, the default), `received` or `given` (the caller's own, public or
 * restricted), or `person` with ?employeeId= (the ones that person received and the caller may see). ?before=<id> and
 * ?limit= (at most 100) page through them.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("recognitions");
    if (off) return off;
    const { session } = auth;
    const params = new URL(req.url).searchParams;
    const scope = params.get("scope") ?? "board";
    const before = Number(params.get("before"));
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 30));

    const conditions: SQL[] = [];
    if (scope === "board") {
      conditions.push(eq(recognitions.visibility, "public"));
    } else if (scope === "received") {
      conditions.push(eq(recognitions.recipientId, session.uid));
    } else if (scope === "given") {
      conditions.push(eq(recognitions.giverId, session.uid));
    } else if (scope === "person") {
      const id = Number(params.get("employeeId"));
      const person = Number.isInteger(id) && id > 0 ? await getEmployeeRef(id) : null;
      if (!person) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
      conditions.push(eq(recognitions.recipientId, id));
      const seesAll = isPrivilegedRole(session.role) || session.uid === id || isManagerOf(session, person);
      if (!seesAll) conditions.push(or(eq(recognitions.visibility, "public"), eq(recognitions.giverId, session.uid))!);
    } else {
      return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
    }
    if (Number.isInteger(before) && before > 0) conditions.push(lt(recognitions.id, before));

    const rows = await db
      .select({
        id: recognitions.id,
        recipientId: recognitions.recipientId,
        recipientName: recipient.name,
        giverId: recognitions.giverId,
        giverName: giver.name,
        message: recognitions.message,
        value: recognitions.value,
        visibility: recognitions.visibility,
        createdAt: recognitions.createdAt,
      })
      .from(recognitions)
      .innerJoin(recipient, eq(recipient.id, recognitions.recipientId))
      .leftJoin(giver, eq(giver.id, recognitions.giverId))
      .where(and(...conditions))
      .orderBy(desc(recognitions.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    return NextResponse.json({
      items: page.map((r) => ({ ...r, canDelete: canDeleteRecognition(session, r.giverId) })),
      nextBefore: rows.length > limit ? page[page.length - 1].id : null,
    });
  } catch (error) {
    logger.error("Error reading recognitions", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Gives a recognition: { recipientId, message, value?, visibility: "public" | "restricted" }. Any signed-in person, to someone else. */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("recognitions");
    if (off) return off;
    const { session } = auth;
    const body = await req.json().catch(() => ({}));
    const checked = checkRecognition(body, session.uid);
    if ("problem" in checked) return NextResponse.json({ error: RECOGNITION_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });

    const [target] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, checked.values.recipientId), isNull(employees.deactivatedAt)));
    if (!target) return NextResponse.json({ error: RECOGNITION_PROBLEM_MESSAGES.recipient_invalid, code: "recipient_invalid" }, { status: 400 });

    const [{ given }] = await db
      .select({ given: count() })
      .from(recognitions)
      .where(and(eq(recognitions.giverId, session.uid), gte(recognitions.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))));
    if (given >= DAILY_LIMIT) return NextResponse.json({ error: `You can give at most ${DAILY_LIMIT} recognitions a day.`, code: "daily_limit" }, { status: 429 });

    const created = await insertReturning(recognitions, { ...checked.values, giverId: session.uid });
    // The audit log holds who and to whom, never the message.
    await recordAudit(session, "recognition.create", "recognition", created.id, { recipientId: created.recipientId, visibility: created.visibility });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    logger.error("Error giving a recognition", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
