import { describe, expect, it } from "vitest";
import { canDeleteRecognition, canSeeRecognition, checkRecognition } from "@/lib/recognitions";

const ok = { recipientId: 2, message: " Grazie! ", value: "teamwork", visibility: "public" };

describe("checkRecognition", () => {
  it("accepts and trims", () => {
    expect(checkRecognition(ok, 1)).toEqual({ values: { recipientId: 2, message: "Grazie!", value: "teamwork", visibility: "public" } });
    expect(checkRecognition({ ...ok, value: undefined, visibility: "restricted" }, 1)).toEqual({ values: { recipientId: 2, message: "Grazie!", value: null, visibility: "restricted" } });
  });
  it("needs a colleague other than yourself", () => {
    expect(checkRecognition({ ...ok, recipientId: undefined }, 1)).toEqual({ problem: "recipient_invalid" });
    expect(checkRecognition({ ...ok, recipientId: "2" }, 1)).toEqual({ problem: "recipient_invalid" });
    expect(checkRecognition({ ...ok, recipientId: 1 }, 1)).toEqual({ problem: "self_recognition" });
  });
  it("needs a message of a sensible length, a known value and an explicit visibility", () => {
    expect(checkRecognition({ ...ok, message: "  " }, 1)).toEqual({ problem: "message_required" });
    expect(checkRecognition({ ...ok, message: "x".repeat(1001) }, 1)).toEqual({ problem: "message_too_long" });
    expect(checkRecognition({ ...ok, value: "boh" }, 1)).toEqual({ problem: "value_invalid" });
    expect(checkRecognition({ ...ok, visibility: undefined }, 1)).toEqual({ problem: "visibility_invalid" });
    expect(checkRecognition({ ...ok, visibility: "private" }, 1)).toEqual({ problem: "visibility_invalid" });
  });
});

describe("who sees a restricted recognition", () => {
  const rec = { visibility: "restricted", giverId: 1, recipientId: 2 };
  const recipient = { managerId: 5 };
  it("the recipient, the giver, their manager, HR and administrators", () => {
    expect(canSeeRecognition({ uid: 2, role: "employee" }, rec, recipient)).toBe(true);
    expect(canSeeRecognition({ uid: 1, role: "employee" }, rec, recipient)).toBe(true);
    expect(canSeeRecognition({ uid: 5, role: "manager" }, rec, recipient)).toBe(true);
    expect(canSeeRecognition({ uid: 8, role: "hr" }, rec, recipient)).toBe(true);
    expect(canSeeRecognition({ uid: 9, role: "administrator" }, rec, recipient)).toBe(true);
  });
  it("nobody else: a colleague, another manager, a manager only by role", () => {
    expect(canSeeRecognition({ uid: 3, role: "employee" }, rec, recipient)).toBe(false);
    expect(canSeeRecognition({ uid: 6, role: "manager" }, rec, recipient)).toBe(false);
    expect(canSeeRecognition({ uid: 5, role: "employee" }, rec, recipient)).toBe(false);
  });
  it("a public one is seen by everyone", () => {
    expect(canSeeRecognition({ uid: 3, role: "employee" }, { ...rec, visibility: "public" }, recipient)).toBe(true);
  });
  it("delete: the giver, HR and administrators", () => {
    expect(canDeleteRecognition({ uid: 1, role: "employee" }, 1)).toBe(true);
    expect(canDeleteRecognition({ uid: 2, role: "employee" }, 1)).toBe(false);
    expect(canDeleteRecognition({ uid: 8, role: "hr" }, 1)).toBe(true);
    expect(canDeleteRecognition({ uid: 2, role: "employee" }, null)).toBe(false);
  });
});
