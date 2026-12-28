import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, foldLine, isIsoDay, nextDay, type CalendarEvent } from "@/lib/ical";
import { CALENDAR_TOKEN_PREFIX, generateCalendarToken, hashCalendarToken, tokenFromFile } from "@/lib/calendar-feed";

const NOW = Date.parse("2026-12-25T10:00:00Z");
const ev = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({ uid: "plan-1-end@talentforge", date: "2027-01-05", summary: "Fine piano: Leadership", updatedAt: Date.parse("2026-12-01T08:30:00Z"), ...over });

describe("text values", () => {
  it("escapes backslash, semicolon, comma and line breaks", () => {
    expect(escapeText("a,b;c\\d\ne\r\nf")).toBe("a\\,b\\;c\\\\d\\ne\\nf");
  });
});

describe("line folding", () => {
  it("leaves a short line alone and folds a long one at 75 octets, continuing after one space", () => {
    expect(foldLine("SUMMARY:short")).toBe("SUMMARY:short");
    const long = "SUMMARY:" + "x".repeat(200);
    const folded = foldLine(long).split("\r\n");
    expect(folded.length).toBeGreaterThan(2);
    expect(Buffer.byteLength(folded[0])).toBe(75);
    for (const l of folded.slice(1)) {
      expect(l.startsWith(" ")).toBe(true);
      expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    }
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(long);
  });
  it("never cuts a multi-byte character", () => {
    const line = "SUMMARY:" + "è".repeat(120) + "€€€" + "😀".repeat(30);
    const folded = foldLine(line).split("\r\n");
    for (const l of folded) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(line);
  });
});

describe("days", () => {
  it("knows a real day from a wrong one", () => {
    expect(isIsoDay("2027-02-28")).toBe(true);
    expect(isIsoDay("2027-02-30")).toBe(false);
    expect(isIsoDay("2027-2-3")).toBe(false);
    expect(isIsoDay(null)).toBe(false);
  });
  it("gives the next day across month and year ends and leap days", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
    expect(nextDay("2027-02-28")).toBe("2027-03-01");
  });
});

describe("buildCalendar", () => {
  const text = buildCalendar([ev({ description: "Piano: A, B", url: "https://hr.example.com/?plan=1" }), ev({ uid: "x", date: "2027-02-30" })], { name: "TalentForge: scadenze", now: NOW });
  const lines = text.split("\r\n");

  it("is a calendar with CRLF line ends and a closing line break", () => {
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines[lines.length - 2]).toBe("END:VCALENDAR");
    expect(lines[lines.length - 1]).toBe("");
    expect(text).not.toMatch(/[^\r]\n/);
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("METHOD:PUBLISH");
    expect(lines).toContain("X-WR-CALNAME:TalentForge: scadenze");
    expect(lines).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT6H");
  });
  it("has an all-day event that ends the next day, with a stable uid and the time of the last change", () => {
    expect(lines).toContain("UID:plan-1-end@talentforge");
    expect(lines).toContain("DTSTART;VALUE=DATE:20270105");
    expect(lines).toContain("DTEND;VALUE=DATE:20270106");
    expect(lines).toContain("DTSTAMP:20261201T083000Z");
    expect(lines).toContain("SUMMARY:Fine piano: Leadership");
    expect(lines).toContain("DESCRIPTION:Piano: A\\, B");
    expect(lines).toContain("URL:https://hr.example.com/?plan=1");
    expect(lines).toContain("TRANSP:TRANSPARENT");
  });
  it("leaves out an event with an invalid date", () => {
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(text).not.toContain("UID:x");
  });
  it("is a valid empty calendar with no events", () => {
    expect(buildCalendar([], { name: "N", now: NOW }).split("\r\n").filter((l) => l.startsWith("BEGIN:VEVENT"))).toHaveLength(0);
  });
  it("cannot be broken by a title with line breaks", () => {
    const t = buildCalendar([ev({ summary: "A\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:evil" })], { name: "N", now: NOW });
    expect(t.split("\r\n").filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(t).toContain("SUMMARY:A\\nEND:VEVENT\\nBEGIN:VEVENT\\nSUMMARY:evil");
  });
});

describe("the link secret", () => {
  it("is long, random and recognisable", () => {
    const t = generateCalendarToken();
    expect(t.startsWith(CALENDAR_TOKEN_PREFIX)).toBe(true);
    expect(t).toHaveLength(4 + 43);
    expect(generateCalendarToken()).not.toBe(t);
  });
  it("is stored as a SHA-256", () => {
    expect(hashCalendarToken("cal_x")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("is read from the file name only when it has the right shape", () => {
    const t = generateCalendarToken();
    expect(tokenFromFile(`${t}.ics`)).toBe(t);
    expect(tokenFromFile(t)).toBeNull();
    expect(tokenFromFile(`${t}x.ics`)).toBeNull();
    expect(tokenFromFile("cal_short.ics")).toBeNull();
    expect(tokenFromFile(`${t}.ics/../x`)).toBeNull();
    expect(tokenFromFile(`hrd_${t.slice(4)}.ics`)).toBeNull();
  });
});
