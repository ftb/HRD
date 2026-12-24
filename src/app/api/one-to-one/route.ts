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

/**
 * GET /api/one-to-one — the 1:1 meetings of a person, newest first, each with the caller's own private note.
 *
 * Access: signed-in, and the "1:1 meetings" module must be on (403 `module_disabled`). The caller needs a part in the
 * person's meetings (`personAccess`): the person, their direct manager, or a privileged role (HR, HR Development, administrators: read-only "viewer";
 * HR Development has no part). Private notes are read only for the person and the manager, and only their own.
 * Query: `employeeId` — default: the caller.
 * Returns: 200 `{ person: { id, name, title }, meetings: [{ id, employeeId, heldOn, topic, notes, nextSteps,
 * createdBy, createdByName, updatedAt, privateNote, canDelete }], canWrite, role }` (`role` is `employee`, `manager` or `viewer`).
 * Errors: 400 invalid employee id; 404 employee not found; 403 `module_disabled` or no part in that person's
 * meetings; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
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

/**
 * POST /api/one-to-one — adds a meeting for a person.
 *
 * Access: signed-in, module on, and the caller is the person or their direct manager (the privileged roles can read
 * but not write).
 * Body: `{ employeeId? (default: the caller), heldOn (YYYY-MM-DD), topic (max 200), notes?, nextSteps? (max 10000, empty = none),
 * privateNote? (max 10000; saved as the caller's own private note) }`.
 * Effects: audit `one_to_one.create` (who and which meeting, never the text).
 * Returns: 201 with the meeting and `privateNote`.
 * Errors: 400 invalid employee id; 400 `date_invalid`, `topic_required`, `topic_too_long`, `text_too_long`,
 * `text_invalid`; 404 employee not found; 403 `module_disabled`, no part in the meetings or read-only role;
 * 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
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
