import { describe, expect, it } from "vitest";
import { DIGEST_MAX_ITEMS, digestTimeZone, digestsDue, isEmailMode, zonedParts } from "@/lib/digest-rules";
import { digestMail, type QueuedRow } from "@/lib/digest-mail";

const ROME = "Europe/Rome";

describe("zonedParts", () => {
  it("reads the day, hour and weekday in the zone, with the winter and the summer offset", () => {
    // Wed 16 Dec 2026 06:59 UTC = 07:59 in Rome (CET, +1)
    expect(zonedParts(new Date("2026-12-16T06:59:00Z"), ROME)).toEqual({ date: "2026-12-16", hour: 7, weekday: 3 });
    // Mon 13 Jul 2026 06:00 UTC = 08:00 in Rome (CEST, +2)
    expect(zonedParts(new Date("2026-07-13T06:00:00Z"), ROME)).toEqual({ date: "2026-07-13", hour: 8, weekday: 1 });
  });

  it("changes day at the zone's midnight, not at UTC's", () => {
    // 23:30 UTC on Tuesday is 00:30 on Wednesday in Rome
    expect(zonedParts(new Date("2026-12-15T23:30:00Z"), ROME)).toEqual({ date: "2026-12-16", hour: 0, weekday: 3 });
  });

  it("never says hour 24", () => {
    expect(zonedParts(new Date("2026-12-15T23:00:00Z"), ROME).hour).toBe(0);
  });
});

describe("digestsDue", () => {
  const none = { lastDaily: null, lastWeekly: null };

  it("waits for the hour", () => {
    expect(digestsDue(new Date("2026-12-16T06:59:00Z"), 8, none, ROME)).toEqual([]); // 07:59 in Rome
    expect(digestsDue(new Date("2026-12-16T07:00:00Z"), 8, none, ROME)).toEqual(["daily"]); // 08:00
  });

  it("sends the daily summary once a day, and later the same day if the server was down at the hour", () => {
    const evening = new Date("2026-12-16T19:00:00Z");
    expect(digestsDue(evening, 8, none, ROME)).toEqual(["daily"]);
    expect(digestsDue(evening, 8, { lastDaily: "2026-12-16", lastWeekly: null }, ROME)).toEqual([]);
    expect(digestsDue(evening, 8, { lastDaily: "2026-12-15", lastWeekly: null }, ROME)).toEqual(["daily"]);
  });

  it("adds the weekly summary on Monday only", () => {
    const monday = new Date("2026-12-14T08:00:00Z"); // Monday 09:00 in Rome
    expect(digestsDue(monday, 8, none, ROME)).toEqual(["daily", "weekly"]);
    expect(digestsDue(monday, 8, { lastDaily: "2026-12-14", lastWeekly: "2026-12-14" }, ROME)).toEqual([]);
    expect(digestsDue(monday, 8, { lastDaily: "2026-12-13", lastWeekly: "2026-12-07" }, ROME)).toEqual(["daily", "weekly"]);
    const tuesday = new Date("2026-12-15T08:00:00Z");
    expect(digestsDue(tuesday, 8, { lastDaily: "2026-12-14", lastWeekly: null }, ROME)).toEqual(["daily"]);
  });

  it("follows the hour the administration sets", () => {
    const t = new Date("2026-12-16T11:00:00Z"); // 12:00 in Rome
    expect(digestsDue(t, 13, none, ROME)).toEqual([]);
    expect(digestsDue(t, 12, none, ROME)).toEqual(["daily"]);
    expect(digestsDue(new Date("2026-12-16T00:00:00Z"), 0, none, ROME)).toEqual(["daily"]); // 01:00, hour 0 = from midnight
  });
});

describe("modes and time zone", () => {
  it("knows the three modes", () => {
    for (const m of ["immediate", "daily", "weekly"]) expect(isEmailMode(m)).toBe(true);
    for (const m of ["none", "", "DAILY", null, undefined, 1]) expect(isEmailMode(m)).toBe(false);
  });

  it("uses Rome unless DIGEST_TIMEZONE names a real zone", () => {
    expect(digestTimeZone({})).toBe("Europe/Rome");
    expect(digestTimeZone({ DIGEST_TIMEZONE: "America/New_York" })).toBe("America/New_York");
    expect(digestTimeZone({ DIGEST_TIMEZONE: "Mars/Olympus" })).toBe("Europe/Rome");
  });
});

describe("digestMail", () => {
  const person = { name: "Alex Rivera", email: "alex@example.com", preferredLanguage: "it" };
  const row = (id: number, over: Partial<QueuedRow> = {}): QueuedRow => ({
    id,
    employeeId: 1,
    kind: "sign_requested",
    planId: 100 + id,
    params: JSON.stringify({ planTitle: `Piano ${id}` }),
    readAt: null,
    ...person,
    ...over,
  });

  it("lists the notifications with the link to each plan, in the person's language", () => {
    const mail = digestMail("daily", person, [row(1), row(2, { kind: "plan_overdue", params: JSON.stringify({ planTitle: "Piano 2", date: "2026-12-01" }) })]);
    expect(mail.to).toBe("alex@example.com");
    expect(mail.subject).toContain("2");
    expect(mail.subject.toLowerCase()).toContain("riepilogo giornaliero");
    expect(mail.text).toContain("Alex Rivera");
    expect(mail.text).toContain("Piano 1");
    expect(mail.text).toContain("/?plan=101");
    expect(mail.text).toContain("/?plan=102");
  });

  it("says weekly in the weekly one, and falls back to English for an unknown language", () => {
    expect(digestMail("weekly", person, [row(1)]).subject.toLowerCase()).toContain("settimanale");
    expect(digestMail("daily", { ...person, preferredLanguage: "xx" }, [row(1)]).subject).toMatch(/daily summary/i);
  });

  it(`shows at most ${DIGEST_MAX_ITEMS} and counts the rest`, () => {
    const rows = Array.from({ length: DIGEST_MAX_ITEMS + 5 }, (_, i) => row(i + 1));
    const mail = digestMail("daily", { ...person, preferredLanguage: "en" }, rows);
    expect(mail.text.match(/^• /gm)?.length).toBe(DIGEST_MAX_ITEMS);
    expect(mail.text).toContain("and 5 more in the app");
    expect(mail.subject).toContain(String(DIGEST_MAX_ITEMS + 5));
  });
});
