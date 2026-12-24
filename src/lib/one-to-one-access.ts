import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oneToOneMeetings } from "@/db/schema";
import { getEmployeeRef } from "@/lib/employee-fields";
import { meetingRole, type MeetingRole } from "@/lib/one-to-one";
import type { SessionData } from "@/lib/session";

/** The caller's part in the meetings of a person, or the response to send when the person does not exist or the caller has no part. */
export async function personAccess(session: SessionData, employeeId: number): Promise<{ employeeId: number; role: Exclude<MeetingRole, null> } | { response: NextResponse }> {
  if (!Number.isInteger(employeeId) || employeeId < 1) return { response: NextResponse.json({ error: "Invalid employee id" }, { status: 400 }) };
  const person = await getEmployeeRef(employeeId);
  if (!person) return { response: NextResponse.json({ error: "Employee not found" }, { status: 404 }) };
  const role = meetingRole(session, person);
  if (!role) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { employeeId, role };
}

/**
 * The meeting and the caller's part in it, or the response to send: 400 for an invalid id, 404 when the meeting does not exist,
 * and the 404 / 403 of the person's own access check.
 */
export async function meetingAccess(session: SessionData, meetingId: number) {
  if (!Number.isInteger(meetingId) || meetingId < 1) return { response: NextResponse.json({ error: "Invalid id" }, { status: 400 }) };
  const [meeting] = await db.select().from(oneToOneMeetings).where(eq(oneToOneMeetings.id, meetingId));
  if (!meeting) return { response: NextResponse.json({ error: "Meeting not found" }, { status: 404 }) };
  const access = await personAccess(session, meeting.employeeId);
  if ("response" in access) return access;
  return { meeting, role: access.role };
}
