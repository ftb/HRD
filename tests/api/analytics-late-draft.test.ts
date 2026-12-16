import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, planIdOfEmployee, reseed } from "./helpers";

/** GET /api/analytics: plans in draft and plans behind schedule (running, planned end date in the past). */

let admin: Client, hr: Client, alex: Client;
let alexPlan: number, priyaPlan: number;

const stats = async (c: Client = admin) => (await c.get("/api/analytics")).body;
// The plan itself (dates) is changed only while it is under review: put it there, then apply the change (which sets the final status).
const patch = async (id: number, body: object) => {
  await admin.patch(`/api/plans/${id}`, { status: "in_progress" }); // a closed plan is reopened first
  await admin.patch(`/api/plans/${id}`, { status: "under_review" });
  return admin.patch(`/api/plans/${id}`, body);
};

beforeAll(async () => {
  await reseed();
  [admin, hr, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.alex].map(loginAs));
  alexPlan = await planIdOfEmployee(admin, await employeeIdByEmail(admin, USERS.alex));
  priyaPlan = await planIdOfEmployee(admin, await employeeIdByEmail(admin, USERS.priya));
});

describe("plans in draft and behind schedule", () => {
  it("reports both counts and a list, the most late first", async () => {
    await patch(alexPlan, { status: "in_progress", startDate: "2019-01-01", targetCompletionDate: "2020-01-01" });
    await patch(priyaPlan, { status: "under_review", startDate: "2019-01-01", targetCompletionDate: "2021-01-01" });
    const s = await stats();
    expect(typeof s.draftPlans).toBe("number");
    expect(s.overduePlans).toBeGreaterThanOrEqual(2);
    expect(s.overduePlanList.length).toBeLessThanOrEqual(8);
    const late = s.overduePlanList.map((p: any) => p.daysLate);
    expect(late).toEqual([...late].sort((a: number, b: number) => b - a));
    const mine = s.overduePlanList.find((p: any) => p.id === alexPlan);
    expect(mine).toMatchObject({ employeeName: "Alex Rivera", targetCompletionDate: "2020-01-01", status: "in_progress" });
    expect(mine.daysLate).toBeGreaterThan(2000);
  });

  it("a draft plan counts as draft and is never late; a completed one is never late", async () => {
    const before = await stats();
    // a draft with an end date already past (a plan only becomes late once it has started)
    const created = await admin.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.david),
      title: "Late draft",
      targetRole: "Lead",
      startDate: "2019-01-01",
      targetCompletionDate: "2020-01-01",
    });
    expect(created.status).toBe(201);
    try {
      const afterDraft = await stats();
      expect(afterDraft.draftPlans).toBe(before.draftPlans + 1);
      expect(afterDraft.overduePlans).toBe(before.overduePlans);
      expect(afterDraft.statusCounts.draft).toBe(afterDraft.draftPlans);
    } finally {
      await admin.delete(`/api/plans/${created.body.id}`);
    }

    // a running late plan that is closed is not late any more
    expect((await admin.patch(`/api/plans/${alexPlan}`, { status: "in_progress" })).status).toBe(200);
    const late = await stats();
    expect((await admin.patch(`/api/plans/${alexPlan}`, { status: "completed" })).status).toBe(200);
    const afterDone = await stats();
    expect(afterDone.overduePlans).toBe(late.overduePlans - 1);
  });

  it("a plan with a future end date is not late", async () => {
    expect((await patch(alexPlan, { status: "in_progress", targetCompletionDate: "2099-12-31" })).status).toBe(200);
    const future = await stats();
    expect(future.overduePlanList.some((p: any) => p.id === alexPlan)).toBe(false);
  });

  it("is for administrators and HR only", async () => {
    expect((await hr.get("/api/analytics")).status).toBe(200);
    expect((await alex.get("/api/analytics")).status).toBe(403);
    expect((await new Client().get("/api/analytics")).status).toBe(401);
  });
});
