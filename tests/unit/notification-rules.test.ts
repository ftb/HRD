import { describe, expect, it } from "vitest";
import { CHECKIN_DAYS, DUE_SOON_DAYS, checkinLate, clampSetting, dueKind, type NotificationKind } from "@/lib/notification-rules";
import { notificationText } from "@/lib/notifications-text";
import { translations } from "@/lib/i18n";

const plan = (over: Record<string, unknown> = {}) => ({
  status: "in_progress",
  startDate: "2026-01-01",
  targetCompletionDate: "2026-06-30",
  createdOn: "2026-01-01",
  lastReviewDate: null as string | null,
  ...over,
});

describe("end date reminders", () => {
  it("warns inside the notice period, on the end date included, and says nothing before it", () => {
    expect(dueKind(plan(), 14, "2026-06-15")).toBeNull();
    expect(dueKind(plan(), 14, "2026-06-16")).toBe("plan_due_soon"); // 14 days before
    expect(dueKind(plan(), 14, "2026-06-30")).toBe("plan_due_soon"); // the planned day itself is still on time
  });

  it("says overdue from the day after the end date", () => {
    expect(dueKind(plan(), 14, "2026-07-01")).toBe("plan_overdue");
    expect(dueKind(plan(), 14, "2027-01-01")).toBe("plan_overdue");
  });

  it("ignores drafts, completed plans and plans without a readable end date", () => {
    expect(dueKind(plan({ status: "draft" }), 14, "2026-07-10")).toBeNull();
    expect(dueKind(plan({ status: "completed" }), 14, "2026-07-10")).toBeNull();
    expect(dueKind(plan({ targetCompletionDate: "" }), 14, "2026-07-10")).toBeNull();
    expect(dueKind(plan({ targetCompletionDate: "soon" }), 14, "2026-07-10")).toBeNull();
  });
});

describe("late check-ins", () => {
  it("counts from the last check-in, or from the start when there is none", () => {
    expect(checkinLate(plan(), 30, "2026-01-30")).toBeNull();
    expect(checkinLate(plan(), 30, "2026-01-31")).toMatchObject({ days: 30, round: 1, since: "2026-01-01" });
    expect(checkinLate(plan({ lastReviewDate: "2026-03-01" }), 30, "2026-03-20")).toBeNull();
    expect(checkinLate(plan({ lastReviewDate: "2026-03-01" }), 30, "2026-03-31")).toMatchObject({ days: 30, since: "2026-03-01" });
  });

  it("comes back after each further period, not every day", () => {
    expect(checkinLate(plan(), 30, "2026-02-15")?.round).toBe(1);
    expect(checkinLate(plan(), 30, "2026-03-01")?.round).toBe(1);
    expect(checkinLate(plan(), 30, "2026-03-02")?.round).toBe(2); // 60 days
  });

  it("does not blame a plan that starts in the future, and ignores drafts and completed plans", () => {
    expect(checkinLate(plan({ startDate: "2026-12-01", createdOn: "2026-01-01" }), 30, "2026-06-01")).toBeNull();
    expect(checkinLate(plan({ status: "draft" }), 30, "2026-12-01")).toBeNull();
    expect(checkinLate(plan({ status: "completed" }), 30, "2026-12-01")).toBeNull();
  });

  it("uses the creation day when the plan has no start date", () => {
    expect(checkinLate(plan({ startDate: null, createdOn: "2026-02-01" }), 30, "2026-03-03")).toMatchObject({ days: 30, since: "2026-02-01" });
  });
});

describe("settings", () => {
  it("keeps a valid whole number in range and falls back to the default otherwise", () => {
    expect(clampSetting("21", DUE_SOON_DAYS)).toBe(21);
    expect(clampSetting("0", DUE_SOON_DAYS)).toBe(DUE_SOON_DAYS.default);
    expect(clampSetting("61", DUE_SOON_DAYS)).toBe(DUE_SOON_DAYS.default);
    expect(clampSetting("2.5", CHECKIN_DAYS)).toBe(CHECKIN_DAYS.default);
    expect(clampSetting(undefined, CHECKIN_DAYS)).toBe(CHECKIN_DAYS.default);
    expect(clampSetting("6", CHECKIN_DAYS)).toBe(CHECKIN_DAYS.default);
  });
});

describe("texts", () => {
  const kinds: NotificationKind[] = ["sign_requested", "sign_waiting", "plan_started", "plan_due_soon", "plan_overdue", "checkin_late"];
  it("are filled in completely in every language", () => {
    for (const language of Object.keys(translations)) {
      for (const kind of kinds) {
        const text = notificationText(kind, { planTitle: "Leadership 2026", date: "2026-06-30", days: 34, otherName: "Alex Rivera" }, language, (d) => d);
        expect(text, `${language}/${kind}`).toContain("Leadership 2026");
        expect(text, `${language}/${kind}`).not.toMatch(/[{}]/);
      }
    }
    expect(notificationText("plan_overdue", { planTitle: "P", date: "2026-06-30" }, "it", (d) => d)).toContain("2026-06-30");
    expect(notificationText("checkin_late", { planTitle: "P", days: 34 }, "it", (d) => d)).toContain("34");
    expect(notificationText("sign_waiting", { planTitle: "P", otherName: "Alex Rivera" }, "de", (d) => d)).toContain("Alex Rivera");
  });
});
