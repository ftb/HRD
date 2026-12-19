import { beforeAll, describe, expect, it } from "vitest";
import { Client, OUTBOX, USERS, employeeIdByEmail, loginAs, mailsTo, reseed } from "./helpers";

/** The email summary of the notifications: the choice of each person, the hour, what a summary holds. */

let admin: Client, hr: Client, sarah: Client, alex: Client;
let alexId: number;

async function createPlan(title: string): Promise<number> {
  const res = await hr.post("/api/plans", { employeeId: alexId, title, targetRole: "Tech Lead", targetCompletionDate: "2027-12-31" });
  expect(res.status).toBe(201);
  return res.body.id;
}

/** Waits until the notification of the plan is in the person's bell (it is created in the background). */
async function waitForNotification(who: Client, planId: number) {
  for (let i = 0; i < 30; i++) {
    const { body } = await who.get("/api/notifications");
    if (body.items.some((n: any) => n.planId === planId)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("the notification never came");
}

/** Sends the summary and, since the notification is queued a moment after it is created, tries again until it holds something. */
async function digest(kind: "daily" | "weekly", expectSomething = true) {
  let last: any;
  for (let i = 0; i < 25; i++) {
    const res = await admin.post("/api/admin/notifications/digest", { kind });
    expect(res.status).toBe(200);
    last = res.body;
    if (!expectSomething || last.notifications > 0) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return last as { people: number; notifications: number; failed: number; skipped: number };
}

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
});

describe("the choice of each person", () => {
  it("is immediate by default and can be daily or weekly, nothing else", async () => {
    expect((await alex.get(`/api/employees/${alexId}`)).body.notifyEmailMode).toBe("immediate");
    for (const mode of ["daily", "weekly", "immediate"]) {
      expect((await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: mode })).status).toBe(200);
      expect((await alex.get(`/api/employees/${alexId}`)).body.notifyEmailMode).toBe(mode);
    }
    for (const bad of ["none", "hourly", "", 1, null]) {
      expect((await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: bad })).status, String(bad)).toBe(400);
    }
    // somebody else's choice is not yours to change
    expect((await sarah.patch(`/api/employees/${alexId}`, { notifyEmailMode: "daily" })).status).toBe(403);
  });
});

describe("sending the summary", () => {
  it("is for administrators only, with a valid kind", async () => {
    expect((await alex.post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(403);
    expect((await sarah.post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(403);
    expect((await new Client().post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(403);
    expect((await hr.post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(403);
    expect((await admin.post("/api/admin/notifications/digest", { kind: "hourly" })).status).toBe(400);
    expect((await admin.post("/api/admin/notifications/digest", {})).status).toBe(400);
    expect((await admin.post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(200);
  });

  it("holds back what is created for a person who chose the daily summary, and sends it once, in one email", async () => {
    await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: "daily", notifyEmail: true });
    const before = OUTBOX ? (await mailsTo(USERS.alex)).length : 0;
    const one = await createPlan("Riepilogo uno");
    const two = await createPlan("Riepilogo due");
    await waitForNotification(alex, one);
    await waitForNotification(alex, two);
    // nothing was sent at the time of the notification
    if (OUTBOX) expect((await mailsTo(USERS.alex)).length).toBe(before);

    // the weekly summary is not theirs
    expect((await digest("weekly", false)).people).toBe(0);

    // a pause: both notifications are queued a moment after they are created
    await new Promise((r) => setTimeout(r, 500));
    const sent = await digest("daily");
    expect(sent.people).toBe(1);
    expect(sent.notifications).toBe(2);
    if (OUTBOX) {
      const mails = (await mailsTo(USERS.alex)).slice(before);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain("2");
      expect(mails[0].text).toContain("Riepilogo uno");
      expect(mails[0].text).toContain("Riepilogo due");
      expect(mails[0].text).toContain(`/?plan=${one}`);
    }

    // sent: not sent again
    expect(await digest("daily", false)).toMatchObject({ people: 0, notifications: 0 });
    for (const id of [one, two]) await hr.delete(`/api/plans/${id}`);
  });

  it("leaves out what the person already read in the app", async () => {
    await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: "daily", notifyEmail: true });
    const plan = await createPlan("Riepilogo già letto");
    await waitForNotification(alex, plan);
    await new Promise((r) => setTimeout(r, 500));
    expect((await alex.patch("/api/notifications", { all: true })).status).toBe(200);
    const res = await digest("daily", false);
    expect(res.people).toBe(0);
    expect(res.skipped).toBeGreaterThanOrEqual(1);
    await hr.delete(`/api/plans/${plan}`);
  });

  it("sends the weekly one to who chose it, and nothing to who switched the emails off", async () => {
    await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: "weekly", notifyEmail: true });
    const plan = await createPlan("Riepilogo settimanale");
    await waitForNotification(alex, plan);
    await new Promise((r) => setTimeout(r, 500));
    expect((await digest("daily", false)).people).toBe(0);
    const week = await digest("weekly");
    expect(week).toMatchObject({ people: 1, notifications: 1 });
    await hr.delete(`/api/plans/${plan}`);

    // emails switched off: the summary mode does not matter, nothing is queued or sent
    await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: "daily", notifyEmail: false });
    const off = await createPlan("Riepilogo spento");
    await waitForNotification(alex, off);
    await new Promise((r) => setTimeout(r, 500));
    expect(await digest("daily", false)).toMatchObject({ people: 0, notifications: 0 });
    await hr.delete(`/api/plans/${off}`);
    await alex.patch(`/api/employees/${alexId}`, { notifyEmailMode: "immediate", notifyEmail: true });
  });
});

describe("the hour of the summaries", () => {
  it("is 8 by default and a whole hour from 0 to 23", async () => {
    expect((await admin.get("/api/admin/settings")).body.settingsMap.digest_hour).toBe("8");
    for (const bad of ["24", "-1", "8.5", "abc", ""]) {
      expect((await admin.patch("/api/admin/settings", { key: "digest_hour", value: bad })).status, bad).toBe(400);
    }
    for (const ok of ["0", "23", "8"]) {
      expect((await admin.patch("/api/admin/settings", { key: "digest_hour", value: ok })).status, ok).toBe(200);
    }
    expect((await admin.get("/api/admin/settings")).body.settingsMap.digest_hour).toBe("8");
  });
});
