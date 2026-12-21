import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, stepAside } from "./helpers";

/** Notifications: signatures, start, end date and check-in reminders; the bell's API; the settings. */

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client;
let alexId: number;
let putBack: () => Promise<void>;

afterAll(async () => {
  await putBack?.();
});

// A person has one plan in progress at a time: what a test started is closed before the next one starts another.
afterEach(async () => {
  const { body } = await admin.get<any[]>("/api/plans");
  for (const p of body.filter((p) => p.employeeId === alexId && p.status === "in_progress")) {
    await admin.patch(`/api/plans/${p.id}`, { status: "completed" });
  }
});

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

async function createPlan(over: Record<string, unknown> = {}): Promise<number> {
  const res = await hr.post("/api/plans", {
    employeeId: alexId,
    title: `Piano notifiche ${Math.random().toString(36).slice(2, 7)}`,
    targetRole: "Tech Lead",
    startDate: iso(-90),
    targetCompletionDate: iso(200),
    ...over,
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

/** The kinds of notification a person has for a plan. The events are created in the background, so wait a moment. */
async function kindsFor(who: Client, planId: number, expected?: number): Promise<string[]> {
  let kinds: string[] = [];
  for (let i = 0; i < 25; i++) {
    const { body } = await who.get("/api/notifications");
    kinds = body.items.filter((n: any) => n.planId === planId).map((n: any) => n.kind);
    if (expected === undefined ? kinds.length > 0 : kinds.length >= expected) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return kinds.sort();
}

async function sign(plan: number, who: Client, field: "employeeSignoff" | "managerSignoff") {
  const res = await who.patch(`/api/plans/${plan}`, { [field]: true });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  // a person has one plan in progress at a time: put Alex's own aside while the tests start others
  putBack = await stepAside(admin, alexId);
});

describe("signatures and start", () => {
  it("asks the person and the manager to sign when the plan is created", async () => {
    const plan = await createPlan();
    expect(await kindsFor(alex, plan)).toEqual(["sign_requested"]);
    expect(await kindsFor(sarah, plan)).toEqual(["sign_requested"]);
    // somebody else's plan is none of Marcus' business
    await new Promise((r) => setTimeout(r, 300));
    expect(await kindsFor(marcus, plan, 0)).toEqual([]);
  });

  it("tells the other person when one has signed, and both when the plan starts", async () => {
    const plan = await createPlan();
    await kindsFor(sarah, plan, 1);
    await sign(plan, alex, "employeeSignoff");
    expect(await kindsFor(sarah, plan, 2)).toEqual(["sign_requested", "sign_waiting"]);
    const waiting = (await sarah.get("/api/notifications")).body.items.find((n: any) => n.planId === plan && n.kind === "sign_waiting");
    expect(waiting.params.otherName).toBe("Alex Rivera");
    expect(await kindsFor(alex, plan)).toEqual(["sign_requested"]); // not told about their own signature

    await sign(plan, sarah, "managerSignoff");
    expect(await kindsFor(alex, plan, 2)).toEqual(["plan_started", "sign_requested"]);
    expect(await kindsFor(sarah, plan, 3)).toEqual(["plan_started", "sign_requested", "sign_waiting"]);
  });
});

describe("reminders for dates", () => {
  it("only administrators can run them now", async () => {
    expect((await alex.post("/api/admin/notifications/scan")).status).toBe(403);
    expect((await sarah.post("/api/admin/notifications/scan")).status).toBe(403);
    expect((await hr.post("/api/admin/notifications/scan")).status).toBe(403);
    expect((await admin.post("/api/admin/notifications/scan")).status).toBe(200);
  });

  it("warns when the end date is near, once, and not for a far one", async () => {
    const near = await createPlan({ targetCompletionDate: iso(5) });
    await sign(near, alex, "employeeSignoff");
    await sign(near, sarah, "managerSignoff");
    await admin.post("/api/admin/notifications/scan");
    expect(await kindsFor(alex, near, 3)).toContain("plan_due_soon");
    expect(await kindsFor(sarah, near, 3)).toContain("plan_due_soon");

    const count = async () => (await alex.get("/api/notifications")).body.items.filter((n: any) => n.planId === near && n.kind === "plan_due_soon").length;
    const before = await count();
    await admin.post("/api/admin/notifications/scan");
    expect(await count()).toBe(before); // the same warning is not sent again

    // a far one is not warned about (one plan at a time is in progress: the near one is closed first)
    expect((await sarah.patch(`/api/plans/${near}`, { status: "completed" })).status).toBe(200);
    const far = await createPlan({ targetCompletionDate: iso(200) });
    await sign(far, alex, "employeeSignoff");
    await sign(far, sarah, "managerSignoff");
    await admin.post("/api/admin/notifications/scan");
    expect(await kindsFor(alex, far, 0)).not.toContain("plan_due_soon");
  });

  it("says a plan is overdue, and late for a check-in, to the person and the manager", async () => {
    const plan = await createPlan({ startDate: iso(-120), targetCompletionDate: iso(-3) });
    await sign(plan, alex, "employeeSignoff");
    await sign(plan, sarah, "managerSignoff");
    const res = await admin.post("/api/admin/notifications/scan");
    expect(res.body.created).toBeGreaterThan(0);
    for (const who of [alex, sarah]) {
      const kinds = await kindsFor(who, plan, 3);
      expect(kinds).toContain("plan_overdue");
      expect(kinds).toContain("checkin_late");
    }
    const late = (await alex.get("/api/notifications")).body.items.find((n: any) => n.planId === plan && n.kind === "checkin_late");
    expect(late.params.days).toBeGreaterThanOrEqual(120);
  });

  it("does not remind about a draft, and a check-in clears the late check-in", async () => {
    const draft = await createPlan({ startDate: iso(-120), targetCompletionDate: iso(-3) });
    await admin.post("/api/admin/notifications/scan");
    expect(await kindsFor(alex, draft)).toEqual(["sign_requested"]);

    const plan = await createPlan({ startDate: iso(-45), targetCompletionDate: iso(100) });
    await sign(plan, alex, "employeeSignoff");
    await sign(plan, sarah, "managerSignoff");
    await admin.post("/api/admin/notifications/scan");
    expect(await kindsFor(alex, plan, 3)).toContain("checkin_late");

    // a check-in today: the next scan finds nothing late (the earlier notification stays in the list)
    const review = await sarah.post(`/api/plans/${plan}/reviews`, {
      reviewerName: "Sarah Jenkins",
      reviewerRole: "Manager",
      reviewDate: iso(0),
      feedback: "Buon avanzamento",
    });
    expect(review.status).toBeLessThan(300);
    const count = async () => (await alex.get("/api/notifications")).body.items.filter((n: any) => n.planId === plan && n.kind === "checkin_late").length;
    const before = await count();
    await admin.post("/api/admin/notifications/scan");
    expect(await count()).toBe(before);
  });
});

describe("the bell", () => {
  it("lists the person's own notifications with the unread count, and marks them as read", async () => {
    const plan = await createPlan();
    await kindsFor(alex, plan);
    const first = (await alex.get("/api/notifications")).body;
    expect(first.unreadCount).toBeGreaterThan(0);
    const item = first.items.find((n: any) => n.planId === plan);
    expect(item).toMatchObject({ kind: "sign_requested", read: false });

    // somebody else cannot mark it
    await marcus.patch("/api/notifications", { ids: [item.id] });
    expect((await alex.get("/api/notifications")).body.items.find((n: any) => n.id === item.id).read).toBe(false);

    await alex.patch("/api/notifications", { ids: [item.id] });
    const after = (await alex.get("/api/notifications")).body;
    expect(after.items.find((n: any) => n.id === item.id).read).toBe(true);
    expect(after.unreadCount).toBe(first.unreadCount - 1);

    await alex.patch("/api/notifications", { all: true });
    expect((await alex.get("/api/notifications")).body.unreadCount).toBe(0);
    expect((await alex.patch("/api/notifications", {})).status).toBe(400);
    expect((await new Client().get("/api/notifications")).status).toBe(401);
  });

  it("drops the plan link when the plan is deleted (the notification goes with it)", async () => {
    const plan = await createPlan();
    await kindsFor(alex, plan);
    expect((await hr.delete(`/api/plans/${plan}`)).status).toBe(200);
    expect(await kindsFor(alex, plan, 0)).toEqual([]);
  });
});

describe("settings and preference", () => {
  it("lets a person switch the email copy off and on (only true or false)", async () => {
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyEmail: false })).status).toBe(200);
    expect((await alex.get(`/api/employees/${alexId}`)).body.notifyEmail).toBe(false);
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyEmail: "no" })).status).toBe(400);
    expect((await alex.patch(`/api/employees/${alexId}`, { notifyEmail: true })).status).toBe(200);
    expect((await alex.get(`/api/employees/${alexId}`)).body.notifyEmail).toBe(true);
  });

  it("keeps the thresholds within their range and uses them", async () => {
    const settings = (await admin.get("/api/admin/settings")).body.settingsMap;
    expect(settings.notify_due_soon_days).toBe("14");
    expect(settings.notify_checkin_days).toBe("30");

    for (const [key, value] of [["notify_due_soon_days", "0"], ["notify_due_soon_days", "61"], ["notify_checkin_days", "6"], ["notify_checkin_days", "abc"]]) {
      const res = await admin.patch("/api/admin/settings", { key, value });
      expect(res.status, `${key}=${value}`).toBe(400);
    }

    // a plan that ends in 18 days is not close with 14, and is with 21
    const plan = await createPlan({ targetCompletionDate: iso(18) });
    await sign(plan, alex, "employeeSignoff");
    await sign(plan, sarah, "managerSignoff");
    await admin.post("/api/admin/notifications/scan");
    expect(await kindsFor(alex, plan, 2)).not.toContain("plan_due_soon");
    expect((await admin.patch("/api/admin/settings", { key: "notify_due_soon_days", value: "21" })).status).toBe(200);
    try {
      await admin.post("/api/admin/notifications/scan");
      expect(await kindsFor(alex, plan, 3)).toContain("plan_due_soon");
    } finally {
      await admin.patch("/api/admin/settings", { key: "notify_due_soon_days", value: "14" });
    }
  });
});
