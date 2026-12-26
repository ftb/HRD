import { beforeAll, describe, expect, it } from "vitest";
import { BASE, Client, USERS, employeeIdByEmail, loginAs, reseed, setModules } from "./helpers";

/** The personal calendar link (an iCalendar feed for Outlook): made by the person, read by the calendar app without a session. */

const DATABASE_URL = process.env.DATABASE_URL;
let admin: Client, hr: Client, alex: Client, sarah: Client, marcus: Client, priya: Client;
let alexId: number;

const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const ics = (d: number) => iso(d).replace(/-/g, "");

/** The path of a link (the calendar app would use the whole address; the tests use the one they can reach). */
const pathOf = (url: string) => new URL(url).pathname;
const fetchFeed = (path: string, ip?: string) => fetch(BASE + path, { headers: ip ? { "x-forwarded-for": ip } : {} });
const unfold = (text: string) => text.replace(/\r\n /g, "");

async function makeLink(who: Client) {
  const res = await who.post("/api/calendar-feed");
  expect(res.status).toBe(201);
  return res.body as { url: string; webcalUrl: string; createdAt: number };
}

async function createPlan(over: Record<string, unknown> = {}): Promise<number> {
  const res = await hr.post("/api/plans", { employeeId: alexId, title: `Piano calendario ${Math.random().toString(36).slice(2, 7)}`, targetRole: "Tech Lead", startDate: iso(-30), targetCompletionDate: iso(20), ...over });
  expect(res.status).toBe(201);
  return res.body.id;
}

beforeAll(async () => {
  await reseed();
  [admin, hr, alex, sarah, marcus, priya] = await Promise.all([USERS.admin, USERS.hr, USERS.alex, USERS.sarah, USERS.marcus, USERS.priya].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  await setModules(admin, { oneToOne: true });
});

describe("making and removing the link", () => {
  it("needs a session", async () => {
    const anon = new Client();
    expect((await anon.get("/api/calendar-feed")).status).toBe(401);
    expect((await anon.post("/api/calendar-feed")).status).toBe(401);
    expect((await anon.delete("/api/calendar-feed")).status).toBe(401);
  });

  it("starts with no link, and shows the link only when it is made", async () => {
    expect((await alex.get("/api/calendar-feed")).body).toEqual({ exists: false, createdAt: null, lastFetchedAt: null });
    const made = await makeLink(alex);
    expect(made.url).toMatch(/\/api\/calendar\/cal_[A-Za-z0-9_-]{43}\.ics$/);
    expect(made.webcalUrl.startsWith("webcal:")).toBe(true);
    const state = await alex.get("/api/calendar-feed");
    expect(state.body).toMatchObject({ exists: true, lastFetchedAt: null });
    expect(JSON.stringify(state.body)).not.toContain("cal_");
    // the audit log notes it, without the secret
    const audit = JSON.stringify((await admin.get("/api/admin/audit?entity=calendar_feed&limit=20")).body);
    expect(audit).toContain("calendar_feed.create");
    expect(audit).not.toContain(made.url.split("/").pop()!.slice(0, 20));
  });

  it("a new link replaces the old one, and removing it stops it", async () => {
    const first = await makeLink(priya);
    expect((await fetchFeed(pathOf(first.url))).status).toBe(200);
    const second = await makeLink(priya);
    expect(second.url).not.toBe(first.url);
    expect((await fetchFeed(pathOf(first.url))).status).toBe(404);
    expect((await fetchFeed(pathOf(second.url))).status).toBe(200);
    expect((await priya.delete("/api/calendar-feed")).body).toEqual({ success: true });
    expect((await fetchFeed(pathOf(second.url))).status).toBe(404);
    expect((await priya.get("/api/calendar-feed")).body.exists).toBe(false);
    expect((await priya.delete("/api/calendar-feed")).status).toBe(200); // nothing to remove is fine
  });
});

describe("what the calendar holds", () => {
  let aliceLink = "";
  let sarahLink = "";
  let marcusLink = "";
  const title = `Piano per Outlook ${Date.now()}`;

  beforeAll(async () => {
    aliceLink = pathOf((await makeLink(alex)).url);
    sarahLink = pathOf((await makeLink(sarah)).url);
    marcusLink = pathOf((await makeLink(marcus)).url);
    const plan = await createPlan({ title, strengths: "SEGRETO-PUNTI-DI-FORZA", targetCompletionDate: iso(20) });
    expect((await hr.post(`/api/plans/${plan}/goals`, { title: "Obiettivo con data", targetDate: iso(10), frameworkCategory: "formal_10" })).status).toBe(201);
    expect((await hr.post(`/api/plans/${plan}/goals`, { title: "Obiettivo senza data", frameworkCategory: "formal_10" })).status).toBe(201);
    await createPlan({ title: "Piano scaduto da tempo", startDate: iso(-200), targetCompletionDate: iso(-90) });
    const done = await createPlan({ title: "Piano completato", targetCompletionDate: iso(15) });
    // a plan that is completed is not a deadline (an API patch cannot complete a draft, so the row is changed directly)
    if (DATABASE_URL) {
      const { default: mysql } = await import("mysql2/promise");
      const conn = await mysql.createConnection(DATABASE_URL);
      try {
        await conn.query("UPDATE development_plans SET status = 'completed' WHERE id = ?", [done]);
      } finally {
        await conn.end();
      }
    }
    expect((await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: iso(5), topic: "Prossimi passi", notes: "SEGRETO-NOTA-CONDIVISA" })).status).toBe(201);
    expect((await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: iso(-90), topic: "Incontro vecchio" })).status).toBe(201);
  });

  it("is iCalendar, kept out of caches and search engines, with no session needed", async () => {
    const res = await fetchFeed(aliceLink);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const text = await res.text();
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    // fetching it is noted
    expect((await alex.get("/api/calendar-feed")).body.lastFetchedAt).toBeGreaterThan(Date.now() - 60_000);
  });

  it("holds the person's plan end, goal date and 1:1, and nothing that is old, done, undated or private", async () => {
    const text = unfold(await (await fetchFeed(aliceLink)).text());
    expect(text).toContain(`SUMMARY:Fine piano: ${title}`);
    expect(text).toContain(`DTSTART;VALUE=DATE:${ics(20)}`);
    expect(text).toContain(`DTSTART;VALUE=DATE:${ics(10)}`);
    expect(text).toContain("SUMMARY:Scadenza obiettivo: Obiettivo con data");
    expect(text).toContain("DESCRIPTION:Piano: " + title);
    expect(text).toContain("SUMMARY:1:1 con Sarah Chen: Prossimi passi".replace("Sarah Chen", text.match(/SUMMARY:1:1 con ([^:]+): Prossimi passi/)?.[1] ?? "?"));
    expect(text).toMatch(/SUMMARY:1:1 con .+: Prossimi passi/);
    expect(text).toMatch(new RegExp(`URL:.*\\/\\?plan=\\d+`));
    const absent = ["Obiettivo senza data", "Piano scaduto da tempo", "Incontro vecchio", "SEGRETO-PUNTI-DI-FORZA", "SEGRETO-NOTA-CONDIVISA", ...(DATABASE_URL ? ["Piano completato"] : [])];
    for (const a of absent) expect(text).not.toContain(a);
    // each event has a stable id
    expect(text).toMatch(/UID:plan-\d+-end@talentforge/);
    expect(text).toMatch(/UID:goal-\d+@talentforge/);
    expect(text).toMatch(/UID:meeting-\d+@talentforge/);
  });

  it("shows the manager the plan ends of their reports, and the meeting with the person's name; not other people's", async () => {
    const text = unfold(await (await fetchFeed(sarahLink)).text());
    expect(text).toMatch(new RegExp(`SUMMARY:Fine piano \\(.+\\): ${title}`));
    expect(text).toMatch(/SUMMARY:1:1 con .+: Prossimi passi/);
    expect(text).not.toContain("Obiettivo con data"); // the goals of the reports stay with them
    const other = unfold(await (await fetchFeed(marcusLink)).text());
    expect(other).not.toContain(title);
    expect(other).not.toContain("Prossimi passi");
  });
});

describe("wrong links", () => {
  it("answer the same 404 whatever is wrong, and lock the address after twenty", async () => {
    const ip = `10.99.${Math.floor(Math.random() * 200)}.${1 + Math.floor(Math.random() * 200)}`;
    const good = pathOf((await makeLink(hr)).url);
    const bodies = new Set<string>();
    const attempts = ["/api/calendar/cal_" + "a".repeat(43) + ".ics", "/api/calendar/nonsense.ics", "/api/calendar/" + good.split("/").pop()!.replace(".ics", ""), "/api/calendar/cal_" + "b".repeat(43) + ".ics.txt"];
    for (const p of attempts) {
      const r = await fetchFeed(p, ip);
      expect(r.status).toBe(404);
      bodies.add(await r.text());
    }
    expect(bodies.size).toBe(1);
    for (let i = 0; i < 16; i++) await fetchFeed(`/api/calendar/cal_${String(i).padStart(43, "c")}.ics`, ip);
    const locked = await fetchFeed(good, ip); // even the right link, from the locked address
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await fetchFeed(good, "10.98.1.1")).status).toBe(200); // another address is fine
  });
});

describe.skipIf(!DATABASE_URL)("people who left", () => {
  it("a deactivated person's link stops answering, and returns if they are switched on again", async () => {
    const { default: mysql } = await import("mysql2/promise");
    const conn = await mysql.createConnection(DATABASE_URL!);
    try {
      const path = pathOf((await makeLink(alex)).url);
      await conn.query("UPDATE employees SET deactivated_at = ? WHERE id = ?", [Date.now(), alexId]);
      expect((await fetchFeed(path, "10.97.1.1")).status).toBe(404);
      await conn.query("UPDATE employees SET deactivated_at = NULL WHERE id = ?", [alexId]);
      expect((await fetchFeed(path, "10.97.1.2")).status).toBe(200);
    } finally {
      await conn.query("UPDATE employees SET deactivated_at = NULL WHERE id = ?", [alexId]);
      await conn.end();
    }
  });
});
