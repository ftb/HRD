import { describe, expect, it } from "vitest";
import { canDeleteMeeting, canReadMeetings, canWriteMeetings, checkMeeting, checkPrivateNote, hasPrivateNote, meetingRole } from "@/lib/one-to-one";

const person = { id: 10, managerId: 20 };

describe("who has a part in the 1:1 meetings of a person", () => {
  it("is the person, their manager, or a viewer (HR, HR Development, administrator)", () => {
    expect(meetingRole({ uid: 10, role: "employee" }, person)).toBe("employee");
    expect(meetingRole({ uid: 20, role: "manager" }, person)).toBe("manager");
    expect(meetingRole({ uid: 1, role: "hr" }, person)).toBe("viewer");
    expect(meetingRole({ uid: 2, role: "administrator" }, person)).toBe("viewer");
    expect(meetingRole({ uid: 3, role: "hr_development" }, person)).toBe("viewer");
  });
  it("is nobody else: another manager, a colleague, a manager only by role", () => {
    expect(meetingRole({ uid: 21, role: "manager" }, person)).toBeNull();
    expect(meetingRole({ uid: 30, role: "employee" }, person)).toBeNull();
    expect(meetingRole({ uid: 20, role: "employee" }, person)).toBeNull();
    expect(meetingRole({ uid: 20, role: "manager" }, { id: 10, managerId: null })).toBeNull();
  });
  it("reads for all, writes and keeps private notes only for the two participants", () => {
    expect(canReadMeetings("viewer")).toBe(true);
    expect(canReadMeetings(null)).toBe(false);
    for (const r of ["employee", "manager"] as const) {
      expect(canWriteMeetings(r)).toBe(true);
      expect(hasPrivateNote(r)).toBe(true);
    }
    expect(canWriteMeetings("viewer")).toBe(false);
    expect(hasPrivateNote("viewer")).toBe(false);
  });
  it("deletes: the author, HR and administrators", () => {
    expect(canDeleteMeeting("manager", 20, 20)).toBe(true);
    expect(canDeleteMeeting("employee", 20, 10)).toBe(false);
    expect(canDeleteMeeting("viewer", 20, 1)).toBe(true);
    expect(canDeleteMeeting("manager", null, 20)).toBe(false);
  });
});

describe("checkMeeting", () => {
  it("needs a real date and a topic for a new meeting", () => {
    expect(checkMeeting({ topic: "x" }, false)).toEqual({ problem: "date_invalid" });
    expect(checkMeeting({ heldOn: "2026-02-30", topic: "x" }, false)).toEqual({ problem: "date_invalid" });
    expect(checkMeeting({ heldOn: "2026-03-01", topic: "  " }, false)).toEqual({ problem: "topic_required" });
    expect(checkMeeting({ heldOn: "2026-03-01", topic: "x".repeat(201) }, false)).toEqual({ problem: "topic_too_long" });
  });
  it("trims and empties", () => {
    expect(checkMeeting({ heldOn: "2026-03-01", topic: " Obiettivi ", notes: "  ", nextSteps: "Fare" }, false)).toEqual({
      values: { heldOn: "2026-03-01", topic: "Obiettivi", notes: null, nextSteps: "Fare" },
    });
  });
  it("checks only what a change sends", () => {
    expect(checkMeeting({}, true)).toEqual({ values: {} });
    expect(checkMeeting({ topic: "" }, true)).toEqual({ problem: "topic_required" });
    expect(checkMeeting({ notes: 5 }, true)).toEqual({ problem: "text_invalid" });
    expect(checkMeeting({ notes: "x".repeat(10001) }, true)).toEqual({ problem: "text_too_long" });
  });
  it("private note: not sent, removed, or text", () => {
    expect(checkPrivateNote(undefined)).toEqual({ note: undefined });
    expect(checkPrivateNote("")).toEqual({ note: null });
    expect(checkPrivateNote("ok")).toEqual({ note: "ok" });
    expect(checkPrivateNote(3)).toEqual({ problem: "text_invalid" });
  });
});
