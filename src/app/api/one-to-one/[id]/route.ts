import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { oneToOneMeetings, oneToOnePrivateNotes } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";
import { MEETING_PROBLEM_MESSAGES, canDeleteMeeting, canWriteMeetings, checkMeeting, checkPrivateNote } from "@/lib/one-to-one";
import { meetingAccess } from "@/lib/one-to-one-access";
import { deleteOwnPrivateNote, saveOwnPrivateNote } from "@/lib/one-to-one-notes";

/**
 * Changes a meeting: date, topic, shared notes, next steps, and the caller's own private note (`privateNote`: text, or
 * "" to remove it). Only the person and their manager.
 *
 * PATCH /api/one-to-one/{id}
 *
 * Access: signed-in, module on, and the caller is the person the meeting is about or their direct manager.
 * Path: `id` — the meeting id.
 * Body: any of `{ heldOn, topic, notes, nextSteps, privateNote }` (same limits as on creation). `privateNote` is
 * the caller's own note only: a text saves it, "" or null removes it, omitted leaves it as is.
 * Effects: audit `one_to_one.update`.
 * Returns: 200 with the meeting and the caller's `privateNote`.
 * Errors: 400 invalid id; 400 "Nothing to change"; 400 `date_invalid`, `topic_required`, `topic_too_long`,
 * `text_too_long`, `text_invalid`; 404 meeting not found; 403 `module_disabled`, no part or read-only role;
 * 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("oneToOne");
    if (off) return off;
    const found = await meetingAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    if (!canWriteMeetings(found.role)) return NextResponse.json({ error: "Forbidden: only the person and their manager write 1:1 notes." }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const checked = checkMeeting(body, true);
    if ("problem" in checked) return NextResponse.json({ error: MEETING_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });
    const note = checkPrivateNote(body.privateNote);
    if ("problem" in note) return NextResponse.json({ error: MEETING_PROBLEM_MESSAGES[note.problem], code: note.problem }, { status: 400 });
    if (Object.keys(checked.values).length === 0 && note.note === undefined) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });

    const meeting = Object.keys(checked.values).length
      ? await updateReturning(oneToOneMeetings, found.meeting.id, { ...checked.values, updatedAt: new Date() })
      : found.meeting;
    if (typeof note.note === "string") await saveOwnPrivateNote(found.meeting.id, auth.session.uid, note.note);
    else if (note.note === null) await deleteOwnPrivateNote(found.meeting.id, auth.session.uid);
    await recordAudit(auth.session, "one_to_one.update", "one_to_one", found.meeting.id, { employeeId: found.meeting.employeeId });
    const [mine] = await db.select().from(oneToOnePrivateNotes).where(and(eq(oneToOnePrivateNotes.meetingId, found.meeting.id), eq(oneToOnePrivateNotes.authorId, auth.session.uid)));
    return NextResponse.json({ ...meeting, privateNote: mine?.body ?? null });
  } catch (error) {
    logger.error("Error changing a 1:1 meeting", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/one-to-one/{id} — deletes a meeting with all the notes on it.
 *
 * Access: signed-in, module on, and either HR / administrators (viewers) or the person / manager who created it.
 * Path: `id` — the meeting id.
 * Effects: audit `one_to_one.delete`.
 * Returns: 200 `{ success: true }`.
 * Errors: 400 invalid id; 404 meeting not found; 403 `module_disabled`, no part in the meetings, or not the
 * author; 401, 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("oneToOne");
    if (off) return off;
    const found = await meetingAccess(auth.session, parseInt((await context.params).id, 10));
    if ("response" in found) return found.response;
    if (!canDeleteMeeting(found.role, found.meeting.createdBy, auth.session.uid)) return NextResponse.json({ error: "Forbidden: only the author of the meeting, HR and administrators delete it." }, { status: 403 });
    await db.delete(oneToOneMeetings).where(eq(oneToOneMeetings.id, found.meeting.id));
    await recordAudit(auth.session, "one_to_one.delete", "one_to_one", found.meeting.id, { employeeId: found.meeting.employeeId });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting a 1:1 meeting", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
