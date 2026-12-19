import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { employees, oneToOneMeetings, oneToOnePrivateNotes } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";
import { MEETING_PROBLEM_MESSAGES, canWriteMeetings, checkMeeting, checkPrivateNote, hasPrivateNote } from "@/lib/one-to-one";
import { personAccess } from "@/lib/one-to-one-access";
import { saveOwnPrivateNote } from "@/lib/one-to-one-notes";

/** The 1:1 meetings of a person, newest first: ?employeeId= (default: the caller). Includes the caller's own private note on each. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("oneToOne");
    if (off) return off;
    const raw = new URL(req.url).searchParams.get("employeeId");
    const employeeId = raw === null ? auth.session.uid : Number(raw);
    const access = await personAccess(auth.session, employeeId);
    if ("response" in access) return access.response;

    const [person] = await db.select({ id: employees.id, name: employees.name, title: employees.title }).from(employees).where(eq(employees.id, employeeId));
    const rows = await db.select().from(oneToOneMeetings).where(eq(oneToOneMeetings.employeeId, employeeId)).orderBy(desc(oneToOneMeetings.heldOn), desc(oneToOneMeetings.id));
    const authors = [...new Set(rows.map((r) => r.createdBy).filter((x): x is number => x !== null))];
    const names = authors.length ? await db.select({ id: employees.id, name: employees.name }).from(employees).where(inArray(employees.id, authors)) : [];
    // Only the caller's own private notes are read: nobody else's, whatever their role.
    const mine = rows.length && hasPrivateNote(access.role)
      ? await db.select().from(oneToOnePrivateNotes).where(and(eq(oneToOnePrivateNotes.authorId, auth.session.uid), inArray(oneToOnePrivateNotes.meetingId, rows.map((r) => r.id))))
      : [];
    const meetings = rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      heldOn: r.heldOn,
      topic: r.topic,
      notes: r.notes,
      nextSteps: r.nextSteps,
      createdBy: r.createdBy,
      createdByName: names.find((n) => n.id === r.createdBy)?.name ?? null,
      updatedAt: r.updatedAt,
      privateNote: mine.find((m) => m.meetingId === r.id)?.body ?? null,
      canDelete: access.role === "viewer" || (canWriteMeetings(access.role) && r.createdBy === auth.session.uid),
    }));
    return NextResponse.json({ person, meetings, canWrite: canWriteMeetings(access.role), role: access.role });
  } catch (error) {
    logger.error("Error reading 1:1 meetings", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Adds a meeting: { employeeId? (default: the caller), heldOn, topic, notes?, nextSteps?, privateNote? }. Only the person and their manager. */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("oneToOne");
    if (off) return off;
    const body = await req.json().catch(() => ({}));
    const access = await personAccess(auth.session, body.employeeId === undefined ? auth.session.uid : Number(body.employeeId));
    if ("response" in access) return access.response;
    if (!canWriteMeetings(access.role)) return NextResponse.json({ error: "Forbidden: only the person and their manager write 1:1 notes." }, { status: 403 });

    const checked = checkMeeting(body, false);
    if ("problem" in checked) return NextResponse.json({ error: MEETING_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    const note = checkPrivateNote(body.privateNote);
    if ("problem" in note) return NextResponse.json({ error: MEETING_PROBLEM_MESSAGES[note.problem], code: note.problem }, { status: 400 });

    const meeting = await insertReturning(oneToOneMeetings, {
      employeeId: access.employeeId,
      heldOn: checked.values.heldOn!,
      topic: checked.values.topic!,
      notes: checked.values.notes ?? null,
      nextSteps: checked.values.nextSteps ?? null,
      createdBy: auth.session.uid,
    });
    if (note.note) await saveOwnPrivateNote(meeting.id, auth.session.uid, note.note);
    // The audit log never holds the text of the notes: only who and which meeting.
    await recordAudit(auth.session, "one_to_one.create", "one_to_one", meeting.id, { employeeId: access.employeeId });
    return NextResponse.json({ ...meeting, privateNote: note.note ?? null }, { status: 201 });
  } catch (error) {
    logger.error("Error adding a 1:1 meeting", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
