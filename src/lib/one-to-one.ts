/**
 * 1:1 meetings between a person and their manager. Pure functions (no database): who may do what, and the checks.
 *
 * - Read the shared notes: the person, their manager, and the privileged roles (HR, HR Development, administrators).
 * - Write (add, change): the two participants, the person and their manager.
 * - Private notes: each participant has their own; only the author reads it (not HR, not HR Development, not administrators).
 * - Delete: whoever created the meeting, and the privileged roles.
 */
import { isPrivilegedRole } from "@/lib/roles";
import { isIsoDate } from "@/lib/plan-dates";

/**
 * Longest meeting topic accepted, in characters.
 */
export const MAX_TOPIC = 200;
/**
 * Longest note (shared, next steps or private) accepted, in characters.
 */
export const MAX_NOTES = 10000;

/**
 * The caller's part in the meetings of a person; see `meetingRole`.
 */
export type MeetingRole = "employee" | "manager" | "viewer" | null;

/** The caller's part in the meetings of a person: `employee` (the person), `manager` (their manager), `viewer` (any privileged role: administrator, HR, HR Development), or null (none). */
export function meetingRole(caller: { uid: number; role: string }, person: { id: number; managerId: number | null }): MeetingRole {
  if (caller.uid === person.id) return "employee";
  if (caller.role === "manager" && person.managerId !== null && person.managerId === caller.uid) return "manager";
  if (isPrivilegedRole(caller.role)) return "viewer";
  return null;
}

/**
 * Whether the role may read the shared part of the meetings (any role but null).
 */
export const canReadMeetings = (role: MeetingRole): boolean => role !== null;
/** Adding and changing: only the two who hold the meeting. */
export const canWriteMeetings = (role: MeetingRole): boolean => role === "employee" || role === "manager";
/** A private note exists only for the participants. */
export const hasPrivateNote = canWriteMeetings;
/**
 * Whether the role may delete a meeting: a viewer (a privileged role), or a participant who created it.
 */
export function canDeleteMeeting(role: MeetingRole, createdBy: number | null, callerId: number): boolean {
  return role === "viewer" || (canWriteMeetings(role) && createdBy === callerId);
}

/**
 * What can be wrong with a meeting or a private note (the `code` of a 400 answer).
 */
export type MeetingProblem = "date_invalid" | "topic_required" | "topic_too_long" | "text_too_long" | "text_invalid";

/**
 * The message of each MeetingProblem, as returned by the API.
 */
export const MEETING_PROBLEM_MESSAGES: Record<MeetingProblem, string> = {
  date_invalid: "The date must be a valid day (YYYY-MM-DD).",
  topic_required: "The topic is required.",
  topic_too_long: `The topic can be at most ${MAX_TOPIC} characters.`,
  text_too_long: `Notes can be at most ${MAX_NOTES} characters.`,
  text_invalid: "Notes must be text.",
};

/**
 * The checked fields of a meeting; only the ones that were sent are present.
 */
export interface MeetingValues {
  heldOn?: string;
  topic?: string;
  notes?: string | null;
  nextSteps?: string | null;
}

function text(value: unknown): { problem: MeetingProblem } | { value: string | null } {
  if (value === null || value === "") return { value: null };
  if (typeof value !== "string") return { problem: "text_invalid" };
  if (value.length > MAX_NOTES) return { problem: "text_too_long" };
  return { value: value.trim() === "" ? null : value };
}

/**
 * Checks the fields of a meeting. A new meeting (`partial` false) needs the date and the topic; a change only checks what is sent.
 * The private note is separate (see `checkPrivateNote`).
 */
export function checkMeeting(input: Record<string, unknown>, partial: boolean): { problem: MeetingProblem } | { values: MeetingValues } {
  const values: MeetingValues = {};
  if (input.heldOn !== undefined || !partial) {
    if (!isIsoDate(input.heldOn)) return { problem: "date_invalid" };
    values.heldOn = input.heldOn;
  }
  if (input.topic !== undefined || !partial) {
    const topic = typeof input.topic === "string" ? input.topic.trim() : "";
    if (!topic) return { problem: "topic_required" };
    if (topic.length > MAX_TOPIC) return { problem: "topic_too_long" };
    values.topic = topic;
  }
  for (const key of ["notes", "nextSteps"] as const) {
    if (input[key] === undefined) continue;
    const checked = text(input[key]);
    if ("problem" in checked) return checked;
    values[key] = checked.value;
  }
  return { values };
}

/** The private note: undefined = not sent (leave as is), null = delete it, a string = the new text. */
export function checkPrivateNote(value: unknown): { problem: MeetingProblem } | { note: string | null | undefined } {
  if (value === undefined) return { note: undefined };
  const checked = text(value);
  return "problem" in checked ? checked : { note: checked.value };
}
