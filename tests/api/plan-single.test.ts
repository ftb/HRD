import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, planIdOfEmployee, reseed } from "./helpers";

/** A person has one plan in progress at a time (src/lib/plan-single.ts). Drafts, plans under review and closed ones do not count. */

let admin: Client, hr: Client, sarah: Client, alex: Client, marcus: Client, priya: Client;
let alexId: number, priyaId: number;
let alexRunning: number; // Alex's plan in progress in the demo data
let alexRunningTitle: string;

const draftFor = async (employeeId: number, title: string) => {
  const res = await hr.post("/api/plans", { employeeId, title, targetRole: "Lead", targetCompletionDate: "2027-12-31" });
  expect(res.status).toBe(201);
  return res.body.id as number;
};
const statusOf = async (id: number) => (await admin.get(`/api/plans/${id}`)).body.status as string;
const inProgressOf = async (employeeId: number) =>
  (await admin.get<any[]>("/api/plans")).body.filter((p) => p.employeeId === employeeId && p.status === "in_progress");

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex, marcus, priya] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex, USERS.marcus, USERS.priya].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  priyaId = await employeeIdByEmail(admin, USERS.priya);
  alexRunning = await planIdOfEmployee(admin, alexId);
  alexRunningTitle = (await admin.get(`/api/plans/${alexRunning}`)).body.title;
  expect(await statusOf(alexRunning)).toBe("in_progress");
});

describe("a second plan cannot be put in progress", () => {
  it("a draft can be written while another plan runs", async () => {
    const id = await draftFor(alexId, "Prossimo piano");
    try {
      expect(await statusOf(id)).toBe("draft");
      expect((await alex.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("the second signature, which would start it, is refused with the reason, and nothing is recorded", async () => {
    const id = await draftFor(alexId, "Secondo piano");
    try {
      expect((await alex.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(200);
      const res = await sarah.patch(`/api/plans/${id}`, { managerSignoff: true });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("plan_in_progress_exists");
      expect(res.body.otherPlanId).toBe(alexRunning);
      expect(res.body.otherPlanTitle).toBe(alexRunningTitle);
      expect(res.body.error).toContain(alexRunningTitle);
      const plan = (await admin.get(`/api/plans/${id}`)).body;
      expect(plan.status).toBe("draft");
      expect(plan.managerSignoff).toBeFalsy();
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("nor can HR set the status, for a draft, or a plan taken out of review or reopened", async () => {
    const id = await draftFor(alexId, "Terzo piano");
    try {
      const res = await hr.patch(`/api/plans/${id}`, { status: "in_progress" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("plan_in_progress_exists");
      expect(await statusOf(id)).toBe("draft");
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("the plan in progress itself is not in the way of its own steps", async () => {
    expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "under_review" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" })).status).toBe(200); // same status: not a change
  });

  it("other people are not affected", async () => {
    // Priya has her own plan running; Alex's does not stop a draft of hers from being written, and she has just one
    const id = await draftFor(priyaId, "Piano di Priya");
    try {
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(409);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
    expect((await inProgressOf(priyaId)).length).toBe(1);
  });
});

describe("once the plan in progress is closed or under review, the next one can start", () => {
  it("completed: the draft starts with the second signature", async () => {
    const id = await draftFor(alexId, "Dopo il completamento");
    try {
      expect((await alex.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(200);
      expect((await sarah.patch(`/api/plans/${alexRunning}`, { status: "completed" })).status).toBe(200);
      expect((await sarah.patch(`/api/plans/${id}`, { managerSignoff: true })).status).toBe(200);
      expect(await statusOf(id)).toBe("in_progress");
      expect((await inProgressOf(alexId)).map((p) => p.id)).toEqual([id]);

      // the closed one cannot be reopened while this one runs; the review ends only when there is room
      const reopen = await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" });
      expect(reopen.status).toBe(409);
      expect(reopen.body.code).toBe("plan_in_progress_exists");
      expect(await statusOf(alexRunning)).toBe("completed");
      expect((await hr.patch(`/api/plans/${id}`, { status: "completed" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" })).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("under review does not count, but ending the review needs the room again", async () => {
    expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "under_review" })).status).toBe(200);
    const id = await draftFor(alexId, "Mentre l'altro è in revisione");
    try {
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(200);
      const end = await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" });
      expect(end.status).toBe(409);
      expect(end.body.otherPlanId).toBe(id);
      expect(await statusOf(alexRunning)).toBe("under_review");
      expect((await hr.patch(`/api/plans/${id}`, { status: "completed" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${alexRunning}`, { status: "in_progress" })).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
    expect((await inProgressOf(alexId)).length).toBe(1);
  });
});

describe("the listing never shows two plans in progress for a person", () => {
  it("one per person in the demo data", async () => {
    const counts = new Map<number, number>();
    for (const p of (await admin.get<any[]>("/api/plans")).body.filter((p) => p.status === "in_progress")) {
      counts.set(p.employeeId, (counts.get(p.employeeId) ?? 0) + 1);
    }
    for (const [, n] of counts) expect(n).toBe(1);
  });
});
