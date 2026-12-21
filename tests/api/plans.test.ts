import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, planIdOfEmployee, reseed, stepAside } from "./helpers";
import { afterAll } from "vitest";

/**
 * Who can see and change a development plan (src/lib/plan-permissions.ts):
 *  - employee: own plan only; goal progress and own signature
 *  - manager: own plan + direct reports' plans; progress, manager signature, plan status, reviews
 *  - HR / administrator: everything
 */

let alexPlan: number; // Alex Rivera (employee, reports to Sarah)
let priyaPlan: number; // Priya Patel (employee, reports to Marcus)
let alexGoals: number[]; // goal ids of Alex's plan
let priyaGoals: number[];

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client, priya: Client;

const review = { feedback: "Good progress", overallRating: "On Track" };

/** A started plan is modified by HR and administrators only while it is under review: put it there, run `fn`, end the review. */
async function whileUnderReview(c: Client, plan: number, fn: () => Promise<void>) {
  expect((await c.patch(`/api/plans/${plan}`, { status: "under_review" })).status).toBe(200);
  try {
    await fn();
  } finally {
    expect((await c.patch(`/api/plans/${plan}`, { status: "in_progress" })).status).toBe(200);
  }
}

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex, priya] = await Promise.all(
    [USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya].map(loginAs)
  );
  alexPlan = await planIdOfEmployee(admin, await employeeIdByEmail(admin, USERS.alex));
  priyaPlan = await planIdOfEmployee(admin, await employeeIdByEmail(admin, USERS.priya));
  alexGoals = (await admin.get(`/api/plans/${alexPlan}`)).body.goals.map((g: any) => g.id);
  priyaGoals = (await admin.get(`/api/plans/${priyaPlan}`)).body.goals.map((g: any) => g.id);
});

describe("visibility", () => {
  const names = async (c: Client) => (await c.get<any[]>("/api/plans")).body.map((p) => p.employeeName).sort();

  it("an employee sees only their own plan", async () => {
    expect(await names(alex)).toEqual(["Alex Rivera"]);
    expect(await names(priya)).toEqual(["Priya Patel"]);
  });

  it("a manager sees the plans of their employees", async () => {
    expect(await names(sarah)).toEqual(["Alex Rivera"]);
    expect(await names(marcus)).toEqual(["Priya Patel"]);
  });

  it("HR and administrators see every plan", async () => {
    const all = await names(admin);
    expect(all.length).toBeGreaterThanOrEqual(6);
    expect(await names(hr)).toEqual(all);
  });

  it("a plan detail is 403 for someone who may not see it", async () => {
    expect((await alex.get(`/api/plans/${priyaPlan}`)).status).toBe(403);
    expect((await priya.get(`/api/plans/${alexPlan}`)).status).toBe(403);
    expect((await sarah.get(`/api/plans/${priyaPlan}`)).status).toBe(403);
    expect((await marcus.get(`/api/plans/${alexPlan}`)).status).toBe(403);
  });

  it("filtering by employeeId cannot reveal other people's plans", async () => {
    const priyaId = await employeeIdByEmail(admin, USERS.priya);
    expect((await alex.get<any[]>(`/api/plans?employeeId=${priyaId}`)).body).toEqual([]);
  });

  it("manager sees nothing of their employee's data on an unrelated plan through goals either", async () => {
    expect((await sarah.patch(`/api/goals/${priyaGoals[0]}`, { status: "completed" })).status).toBe(403);
  });
});

describe("permission flags returned to the UI", () => {
  const flags = async (c: Client, plan: number) => (await c.get(`/api/plans/${plan}`)).body.permissions;

  it("employee", async () => {
    expect(await flags(alex, alexPlan)).toEqual({
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: true,
      canSignAsManager: false,
      canChangeStatus: false,
      canAddReview: false,
      canEditPlan: false,
      underReview: false,
      closed: false,
      needsReviewToEdit: false,
    });
  });

  it("manager on a direct report", async () => {
    expect(await flags(sarah, alexPlan)).toEqual({
      canView: true,
      canUpdateProgress: true,
      canSignAsEmployee: false,
      canSignAsManager: true,
      canChangeStatus: true,
      canAddReview: true,
      canEditPlan: false,
      underReview: false,
      closed: false,
      needsReviewToEdit: false,
    });
  });

  it("HR and administrator: everything, but the plan itself only once a started plan is under review", async () => {
    for (const c of [hr, admin]) {
      expect(await flags(c, priyaPlan)).toEqual({
        canView: true,
        canUpdateProgress: true,
        canSignAsEmployee: true,
        canSignAsManager: true,
        canChangeStatus: true,
        canAddReview: true,
        canEditPlan: false,
        underReview: false,
        closed: false,
        needsReviewToEdit: true,
      });
    }
  });

  it("the list endpoint carries the same flags", async () => {
    const list = (await sarah.get<any[]>("/api/plans")).body;
    expect(list[0].permissions.canSignAsManager).toBe(true);
    expect(list[0].permissions.canEditPlan).toBe(false);
  });
});

describe("employee on their own plan", () => {
  it("can sign as the employee", async () => {
    expect((await alex.patch(`/api/plans/${alexPlan}`, { employeeSignoff: true })).status).toBe(200);
    expect((await alex.get(`/api/plans/${alexPlan}`)).body.employeeSignoff).toBeTruthy();
  });

  it("can change the progress of a goal, and the plan percentage follows", async () => {
    const goal = (await alex.get(`/api/plans/${alexPlan}`)).body.goals.find((g: any) => g.status !== "completed");
    const before = (await alex.get(`/api/plans/${alexPlan}`)).body;
    expect((await alex.patch(`/api/goals/${goal.id}`, { status: "completed" })).status).toBe(200);
    const after = (await alex.get(`/api/plans/${alexPlan}`)).body;
    expect(after.completedGoals).toBe(before.completedGoals + 1);
    expect(after.completionPercentage).toBeGreaterThan(before.completionPercentage);
  });

  it("cannot sign as the manager", async () => {
    expect((await alex.patch(`/api/plans/${alexPlan}`, { managerSignoff: true })).status).toBe(403);
  });

  it.each([
    ["status", { status: "completed" }],
    ["title", { title: "My new title" }],
    ["budget", { budgetAllocated: 999999 }],
    ["target role", { targetRole: "CEO" }],
    ["career vision", { careerVision: "x" }],
    ["mentor", { mentorName: "x" }],
    ["dates", { targetCompletionDate: "2030-01-01" }],
  ])("cannot change the plan %s", async (_label, body) => {
    expect((await alex.patch(`/api/plans/${alexPlan}`, body)).status).toBe(403);
  });

  it("cannot sneak a forbidden field in next to an allowed one", async () => {
    const res = await alex.patch(`/api/plans/${alexPlan}`, { employeeSignoff: false, title: "Hijack" });
    expect(res.status).toBe(403);
    const plan = (await alex.get(`/api/plans/${alexPlan}`)).body;
    expect(plan.title).not.toBe("Hijack");
    expect(plan.employeeSignoff).toBeTruthy(); // the allowed half was not applied either
  });

  it("cannot edit a goal beyond its progress", async () => {
    for (const body of [{ title: "x" }, { cost: 1 }, { description: "x" }, { targetDate: "2030-01-01" }, { evidenceNotes: "x" }]) {
      expect((await alex.patch(`/api/goals/${alexGoals[0]}`, body)).status).toBe(403);
    }
  });

  it("cannot set an invalid goal status", async () => {
    expect((await alex.patch(`/api/goals/${alexGoals[0]}`, { status: "done!" })).status).toBe(400);
  });

  it("cannot add or delete goals, add reviews, create or delete plans", async () => {
    expect((await alex.post(`/api/plans/${alexPlan}/goals`, { title: "g" })).status).toBe(403);
    expect((await alex.delete(`/api/goals/${alexGoals[0]}`)).status).toBe(403);
    expect((await alex.post(`/api/plans/${alexPlan}/reviews`, review)).status).toBe(403);
    expect((await alex.post("/api/plans", { employeeId: 1, title: "t", targetRole: "r" })).status).toBe(403);
    expect((await alex.delete(`/api/plans/${alexPlan}`)).status).toBe(403);
  });
});

describe("employee on someone else's plan", () => {
  it("can do nothing", async () => {
    expect((await alex.patch(`/api/plans/${priyaPlan}`, { employeeSignoff: true })).status).toBe(403);
    expect((await alex.patch(`/api/goals/${priyaGoals[0]}`, { status: "completed" })).status).toBe(403);
    expect((await alex.post(`/api/plans/${priyaPlan}/reviews`, review)).status).toBe(403);
    expect((await alex.post(`/api/employees/${await employeeIdByEmail(admin, USERS.priya)}/competencies`, { competencyId: 1, currentScore: 3 })).status).toBe(403);
  });
});

describe("manager on a direct report's plan", () => {
  it("can sign as the manager but not as the employee", async () => {
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { managerSignoff: true })).status).toBe(200);
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { employeeSignoff: false })).status).toBe(403);
  });

  it("can change the plan status, but cannot put it under review (HR and administrators do that)", async () => {
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { status: "under_review" })).status).toBe(403);
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { status: "completed" })).status).toBe(200);
    expect((await sarah.get(`/api/plans/${alexPlan}`)).body.status).toBe("completed");
    // a closed plan is reopened by HR and administrators only
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { status: "in_progress" })).status).toBe(403);
    expect((await hr.patch(`/api/plans/${alexPlan}`, { status: "in_progress" })).status).toBe(200);
  });

  it("can update goal progress", async () => {
    expect((await sarah.patch(`/api/goals/${alexGoals[0]}`, { status: "in_progress" })).status).toBe(200);
  });

  it("can add a review, recorded under their own name whatever the client sends", async () => {
    const res = await sarah.post(`/api/plans/${alexPlan}/reviews`, { ...review, reviewerName: "Somebody Else" });
    expect(res.status).toBe(201);
    expect(res.body.reviewerName).toBe("Sarah Jenkins");
  });

  it("cannot change plan content, budget, or goals", async () => {
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { title: "x" })).status).toBe(403);
    expect((await sarah.patch(`/api/plans/${alexPlan}`, { budgetAllocated: 1 })).status).toBe(403);
    expect((await sarah.patch(`/api/goals/${alexGoals[0]}`, { title: "x" })).status).toBe(403);
    expect((await sarah.post(`/api/plans/${alexPlan}/goals`, { title: "g" })).status).toBe(403);
    expect((await sarah.delete(`/api/goals/${alexGoals[0]}`)).status).toBe(403);
    expect((await sarah.delete(`/api/plans/${alexPlan}`)).status).toBe(403);
    expect((await sarah.post("/api/plans", { employeeId: 1, title: "t", targetRole: "r" })).status).toBe(403);
  });
});

describe("manager on a plan outside their team", () => {
  it("can do nothing", async () => {
    expect((await sarah.patch(`/api/plans/${priyaPlan}`, { status: "completed" })).status).toBe(403);
    expect((await sarah.patch(`/api/plans/${priyaPlan}`, { managerSignoff: true })).status).toBe(403);
    expect((await sarah.post(`/api/plans/${priyaPlan}/reviews`, review)).status).toBe(403);
  });
});

describe.each([
  ["HR director", () => hr],
  ["administrator", () => admin],
])("%s", (_label, who) => {
  it("can change every part of any plan", async () => {
    const c = who();
    await whileUnderReview(c, priyaPlan, async () => {
      expect((await c.patch(`/api/plans/${priyaPlan}`, { title: "Edited", budgetAllocated: 5000 })).status).toBe(200);
    });
    expect((await c.patch(`/api/plans/${priyaPlan}`, { status: "in_progress", managerSignoff: true, employeeSignoff: true })).status).toBe(200);
    const plan = (await c.get(`/api/plans/${priyaPlan}`)).body;
    expect(plan.title).toBe("Edited");
    expect(plan.budgetAllocated).toBe(5000);
  });

  it("can manage goals and add reviews", async () => {
    const c = who();
    expect((await c.post(`/api/plans/${priyaPlan}/reviews`, review)).status).toBe(201); // check-ins are open on a started plan
    await whileUnderReview(c, priyaPlan, async () => {
      const added = await c.post(`/api/plans/${priyaPlan}/goals`, { title: "Brand new goal", cost: 100 });
      expect(added.status).toBe(201);
      expect((await c.patch(`/api/goals/${added.body.id}`, { title: "Renamed goal", status: "in_progress" })).status).toBe(200);
      expect((await c.post(`/api/plans/${priyaPlan}/reviews`, review)).status).toBe(201);
      expect((await c.delete(`/api/goals/${added.body.id}`)).status).toBe(200);
    });
  });

  it("can create and delete a plan", async () => {
    const c = who();
    const david = await employeeIdByEmail(admin, USERS.david);
    const created = await c.post("/api/plans", {
      employeeId: david,
      title: "Created by test",
      targetRole: "Lead",
      targetCompletionDate: "2027-06-30",
      goals: [{ title: "Goal A" }, { title: "Goal B" }],
    });
    expect(created.status).toBe(201);
    const detail = (await c.get(`/api/plans/${created.body.id}`)).body;
    expect(detail.goals).toHaveLength(2);
    expect((await c.delete(`/api/plans/${created.body.id}`)).status).toBe(200);
    expect((await c.get(`/api/plans/${created.body.id}`)).status).toBe(404);
  });

  it("gets 400 for a plan without the required fields", async () => {
    expect((await who().post("/api/plans", { title: "no employee" })).status).toBe(400);
  });
});

describe("input handling", () => {
  it("returns 404 for a missing plan and 400 for a bad id", async () => {
    expect((await admin.get("/api/plans/999999")).status).toBe(404);
    expect((await admin.patch("/api/plans/999999", { title: "x" })).status).toBe(404);
    expect((await admin.get("/api/plans/abc")).status).toBe(400);
    expect((await admin.patch("/api/goals/abc", { status: "completed" })).status).toBe(400);
    expect((await admin.patch("/api/goals/999999", { status: "completed" })).status).toBe(404);
  });

  it("ignores unknown fields instead of writing them", async () => {
    await whileUnderReview(admin, priyaPlan, async () => {
      const res = await admin.patch(`/api/plans/${priyaPlan}`, { title: "Known", id: 12345, employeeId: 1, hacked: true });
      expect(res.status).toBe(200);
      const plan = (await admin.get(`/api/plans/${priyaPlan}`)).body;
      expect(plan.employeeId).not.toBe(1);
    });
  });
});

describe("a new plan starts when the employee and the manager have signed", () => {
  // a person has one plan in progress at a time: Alex's own is put aside while these tests start others
  let putBack: () => Promise<void>;
  beforeAll(async () => {
    putBack = await stepAside(admin, await employeeIdByEmail(admin, USERS.alex));
  });
  afterAll(async () => {
    await putBack();
  });
  const create = async () => {
    const res = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.alex),
      title: "Workflow test",
      targetRole: "Lead",
      targetCompletionDate: "2027-06-30",
    });
    expect(res.status).toBe(201);
    return res.body.id as number;
  };
  const status = async (id: number) => (await admin.get(`/api/plans/${id}`)).body.status;

  it("is a draft with no signatures, visible to the employee", async () => {
    const id = await create();
    try {
      expect(await status(id)).toBe("draft");
      expect((await alex.get(`/api/plans/${id}`)).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("stays a draft with one signature and starts with the second, in any order", async () => {
    for (const [first, second] of [
      [[alex, "employeeSignoff"], [sarah, "managerSignoff"]],
      [[sarah, "managerSignoff"], [alex, "employeeSignoff"]],
    ] as const) {
      const id = await create();
      try {
        expect((await first[0].patch(`/api/plans/${id}`, { [first[1]]: true })).status).toBe(200);
        expect(await status(id)).toBe("draft");
        expect((await second[0].patch(`/api/plans/${id}`, { [second[1]]: true })).status).toBe(200);
        expect(await status(id)).toBe("in_progress");
      } finally {
        await hr.delete(`/api/plans/${id}`);
      }
    }
  });

  it("a given signature is final: nobody can withdraw it, and it keeps its date", async () => {
    const id = await create();
    try {
      const before = Date.now();
      expect((await alex.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(200);
      const first = (await admin.get(`/api/plans/${id}`)).body;
      expect(first.employeeSignoff).toBe(true);
      expect(first.employeeSignedAt).toBeGreaterThanOrEqual(before);
      expect(first.employeeSignedAt).toBeLessThanOrEqual(Date.now());
      expect(first.managerSignedAt).toBeNull();

      // withdrawing is refused for everyone, HR and administrators included
      for (const who of [alex, hr, admin]) {
        expect((await who.patch(`/api/plans/${id}`, { employeeSignoff: false })).status).toBe(409);
      }
      // a person without the right still gets 403, not 409
      expect((await sarah.patch(`/api/plans/${id}`, { employeeSignoff: false })).status).toBe(403);
      // signing again changes nothing, the date included
      expect((await hr.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(200);
      const again = (await admin.get(`/api/plans/${id}`)).body;
      expect(again.employeeSignoff).toBe(true);
      expect(again.employeeSignedAt).toBe(first.employeeSignedAt);
      expect(again.status).toBe("draft");

      // the second signature gets its own date and starts the plan; both stay final
      expect((await sarah.patch(`/api/plans/${id}`, { managerSignoff: true })).status).toBe(200);
      const started = (await admin.get(`/api/plans/${id}`)).body;
      expect(started.status).toBe("in_progress");
      expect(started.managerSignedAt).toBeGreaterThanOrEqual(first.employeeSignedAt);
      expect((await sarah.patch(`/api/plans/${id}`, { managerSignoff: false })).status).toBe(409);
      expect((await alex.patch(`/api/plans/${id}`, { employeeSignoff: false })).status).toBe(409);
      const list = (await alex.get<any[]>("/api/plans")).body.find((p) => p.id === id);
      expect(list.employeeSignedAt).toBe(first.employeeSignedAt);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("an HR director can edit a plan that is already running once it is under review", async () => {
    const id = await create();
    try {
      await alex.patch(`/api/plans/${id}`, { employeeSignoff: true });
      await sarah.patch(`/api/plans/${id}`, { managerSignoff: true });
      expect(await status(id)).toBe("in_progress");
      expect((await hr.patch(`/api/plans/${id}`, { status: "under_review" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${id}`, { title: "Edited while running", budgetAllocated: 4200, careerVision: "New vision" })).status).toBe(200);
      const goal = await hr.post(`/api/plans/${id}/goals`, { title: "Added while running" });
      expect(goal.status).toBe(201);
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(200);
      const plan = (await admin.get(`/api/plans/${id}`)).body;
      expect(plan.title).toBe("Edited while running");
      expect(plan.budgetAllocated).toBe(4200);
      expect(plan.goals.map((g: any) => g.title)).toContain("Added while running");
      expect(plan.employeeSignoff && plan.managerSignoff).toBe(true);
      expect(plan.status).toBe("in_progress");
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("respects a status set explicitly together with the signatures, as long as it is a step a draft can make", async () => {
    const id = await create();
    try {
      expect((await hr.patch(`/api/plans/${id}`, { status: "under_review", managerSignoff: true, employeeSignoff: true })).status).toBe(409);
      expect(await status(id)).toBe("draft"); // nothing was written
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress", managerSignoff: true, employeeSignoff: true })).status).toBe(200);
      expect(await status(id)).toBe("in_progress");
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });
});

describe("a plan always has a planned end date", () => {
  const base = async () => ({ employeeId: await employeeIdByEmail(admin, USERS.david), title: "Dates test", targetRole: "Lead" });

  it("cannot be created without it, with an invalid one, or ending before it starts", async () => {
    for (const bad of [undefined, "", "soon", "2026-02-30"]) {
      const res = await hr.post("/api/plans", { ...(await base()), targetCompletionDate: bad });
      expect(res.status).toBe(400);
      expect(res.body.code).toMatch(/^end_/);
    }
    const before = await hr.post("/api/plans", { ...(await base()), startDate: "2027-06-01", targetCompletionDate: "2027-05-31" });
    expect(before.status).toBe(400);
    expect(before.body.code).toBe("end_before_start");
  });

  it("is stored as given and shows in the plan", async () => {
    const created = await hr.post("/api/plans", { ...(await base()), startDate: "2027-01-01", targetCompletionDate: "2027-06-30" });
    expect(created.status).toBe(201);
    try {
      const plan = (await hr.get(`/api/plans/${created.body.id}`)).body;
      expect(plan).toMatchObject({ startDate: "2027-01-01", targetCompletionDate: "2027-06-30" });
    } finally {
      await hr.delete(`/api/plans/${created.body.id}`);
    }
  });

  it("cannot lose it on edit, and the dates stay in order", async () => {
    const created = await hr.post("/api/plans", { ...(await base()), startDate: "2027-01-01", targetCompletionDate: "2027-06-30" });
    const url = `/api/plans/${created.body.id}`;
    try {
      for (const bad of ["", null, "soon"]) expect((await hr.patch(url, { targetCompletionDate: bad })).status).toBe(400);
      expect((await hr.patch(url, { targetCompletionDate: "2026-12-31" })).body.code).toBe("end_before_start");
      expect((await hr.patch(url, { startDate: "2027-07-01" })).body.code).toBe("end_before_start");
      expect((await hr.patch(url, { title: "Renamed" })).status).toBe(200); // other fields are not affected
      expect((await hr.patch(url, { targetCompletionDate: "2027-09-30" })).status).toBe(200);
      expect((await hr.get(url)).body.targetCompletionDate).toBe("2027-09-30");
    } finally {
      await hr.delete(url);
    }
  });

  it("is still the HR/administrator who sets it: others get 403 before any check", async () => {
    expect((await alex.patch(`/api/plans/${alexPlan}`, { targetCompletionDate: "" })).status).toBe(403);
  });
});

describe("a started plan is modified only under review", () => {
  // a person has one plan in progress at a time: Alex's own is put aside while these tests start others
  let putBack: () => Promise<void>;
  beforeAll(async () => {
    putBack = await stepAside(admin, await employeeIdByEmail(admin, USERS.alex));
  });
  afterAll(async () => {
    await putBack();
  });
  const create = async () => {
    const res = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.alex),
      title: "Review rule test",
      targetRole: "Lead",
      targetCompletionDate: "2027-12-31",
      goals: [{ title: "First goal" }],
    });
    expect(res.status).toBe(201);
    const id = res.body.id as number;
    await alex.patch(`/api/plans/${id}`, { employeeSignoff: true });
    await sarah.patch(`/api/plans/${id}`, { managerSignoff: true });
    return id;
  };
  const detail = async (id: number) => (await admin.get(`/api/plans/${id}`)).body;
  const goalOf = async (id: number) => (await detail(id)).goals[0].id as number;

  it("HR and administrators get 409 plan_review_required when they modify a started plan, on every way of doing it", async () => {
    const id = await create();
    try {
      const goal = await goalOf(id);
      for (const c of [hr, admin]) {
        for (const res of [
          await c.patch(`/api/plans/${id}`, { title: "Nope" }),
          await c.patch(`/api/plans/${id}`, { targetCompletionDate: "2028-01-01" }),
          await c.post(`/api/plans/${id}/goals`, { title: "Nope" }),
          await c.patch(`/api/goals/${goal}`, { title: "Nope" }),
          await c.delete(`/api/goals/${goal}`),
        ]) {
          expect(res.status).toBe(409);
          expect(res.body.code).toBe("plan_review_required");
        }
      }
      expect((await detail(id)).title).toBe("Review rule test");
      // what stays open on a started plan: progress, check-ins, status
      expect((await hr.patch(`/api/goals/${goal}`, { status: "in_progress" })).status).toBe(200);
      expect((await hr.post(`/api/plans/${id}/reviews`, review)).status).toBe(201);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("applies to a completed plan as well, and not to a draft", async () => {
    const id = await create();
    try {
      expect((await hr.patch(`/api/plans/${id}`, { status: "completed" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${id}`, { title: "Nope" })).status).toBe(409);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
    const draft = await hr.post("/api/plans", { employeeId: await employeeIdByEmail(admin, USERS.david), title: "Draft", targetRole: "Lead", targetCompletionDate: "2027-12-31" });
    try {
      expect(draft.body.status).toBe("draft");
      expect((await hr.patch(`/api/plans/${draft.body.id}`, { title: "Draft edited" })).status).toBe(200);
      expect((await hr.post(`/api/plans/${draft.body.id}/goals`, { title: "Added to a draft" })).status).toBe(201);
    } finally {
      await hr.delete(`/api/plans/${draft.body.id}`);
    }
  });

  it("only HR and administrators put a plan under review", async () => {
    const id = await create();
    try {
      expect((await sarah.patch(`/api/plans/${id}`, { status: "under_review" })).status).toBe(403);
      expect((await alex.patch(`/api/plans/${id}`, { status: "under_review" })).status).toBe(403);
      expect((await detail(id)).status).toBe("in_progress");
      expect((await admin.patch(`/api/plans/${id}`, { status: "under_review" })).status).toBe(200);
      expect((await detail(id)).permissions).toMatchObject({ underReview: true, canEditPlan: true, needsReviewToEdit: false });
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("under review the employee and the manager can only look: nothing else works", async () => {
    const id = await create();
    try {
      const goal = await goalOf(id);
      expect((await hr.patch(`/api/plans/${id}`, { status: "under_review" })).status).toBe(200);
      for (const c of [alex, sarah]) {
        const seen = await c.get(`/api/plans/${id}`);
        expect(seen.status).toBe(200);
        expect(seen.body.permissions).toEqual({
          canView: true,
          canUpdateProgress: false,
          canSignAsEmployee: false,
          canSignAsManager: false,
          canChangeStatus: false,
          canAddReview: false,
          canEditPlan: false,
          underReview: true,
          closed: false,
          needsReviewToEdit: false,
        });
        expect((await c.patch(`/api/goals/${goal}`, { status: "completed" })).status).toBe(403);
        expect((await c.post(`/api/plans/${id}/reviews`, review)).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { status: "completed" })).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { title: "x" })).status).toBe(403);
      }
      // the list carries the same flags
      expect((await alex.get<any[]>("/api/plans")).body.find((p) => p.id === id).permissions.canUpdateProgress).toBe(false);
      // other people still see nothing
      expect((await marcus.get(`/api/plans/${id}`)).status).toBe(403);
      // HR can do all of it, and ending the review gives the plan back
      expect((await hr.patch(`/api/goals/${goal}`, { status: "completed" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(200);
      expect((await alex.patch(`/api/goals/${goal}`, { status: "in_progress" })).status).toBe(200);
      expect((await sarah.post(`/api/plans/${id}/reviews`, review)).status).toBe(201);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("the change of status is in the audit log", async () => {
    const id = await create();
    try {
      await hr.patch(`/api/plans/${id}`, { status: "under_review" });
      const log = (await admin.get("/api/admin/audit?limit=20")).body.entries;
      expect(log.some((e: any) => e.action === "plan.update" && e.entityId === id && e.details?.status === "under_review")).toBe(true);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });
});

describe("the sequence of the statuses", () => {
  // a person has one plan in progress at a time: Alex's own is put aside while these tests start others
  let putBack: () => Promise<void>;
  beforeAll(async () => {
    putBack = await stepAside(admin, await employeeIdByEmail(admin, USERS.alex));
  });
  afterAll(async () => {
    await putBack();
  });
  const create = async () => {
    const res = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.alex),
      title: "Sequence test",
      targetRole: "Lead",
      targetCompletionDate: "2027-12-31",
    });
    expect(res.status).toBe(201);
    return res.body.id as number;
  };
  const statusOf = async (id: number) => (await admin.get(`/api/plans/${id}`)).body.status as string;
  const set = (c: Client, id: number, status: string) => c.patch(`/api/plans/${id}`, { status });

  it("a draft goes only to in progress", async () => {
    const id = await create();
    try {
      for (const bad of ["completed", "under_review", "needs_attention"]) {
        const res = await set(hr, id, bad);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe("invalid_status_transition");
      }
      expect(await statusOf(id)).toBe("draft");
      expect((await set(sarah, id, "in_progress")).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("an in-progress plan goes to completed (also by the manager) or under review (HR and administrators only), not back to draft", async () => {
    const id = await create();
    try {
      await set(hr, id, "in_progress");
      expect((await set(hr, id, "draft")).status).toBe(409);
      expect((await set(admin, id, "needs_attention")).status).toBe(409);
      expect((await set(sarah, id, "under_review")).status).toBe(403);
      expect((await set(admin, id, "under_review")).status).toBe(200);
      expect((await set(hr, id, "in_progress")).status).toBe(200);
      expect((await set(sarah, id, "completed")).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("under review goes only back to in progress, by HR and administrators", async () => {
    const id = await create();
    try {
      await set(hr, id, "in_progress");
      await set(hr, id, "under_review");
      for (const bad of ["draft", "completed", "needs_attention"]) expect((await set(admin, id, bad)).status).toBe(409);
      expect((await set(sarah, id, "in_progress")).status).toBe(403);
      expect(await statusOf(id)).toBe("under_review");
      expect((await set(admin, id, "in_progress")).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("a completed plan is brought back to in progress by HR and administrators only, and goes nowhere else", async () => {
    const id = await create();
    try {
      await set(hr, id, "in_progress");
      await set(hr, id, "completed");
      expect((await set(sarah, id, "in_progress")).status).toBe(403);
      for (const bad of ["draft", "under_review", "needs_attention"]) expect((await set(admin, id, bad)).status).toBe(409);
      expect(await statusOf(id)).toBe("completed");
      expect((await set(hr, id, "in_progress")).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });

  it("refuses a status that does not exist, and the same status is not an error", async () => {
    const id = await create();
    try {
      for (const bad of ["closed", "", 3, null]) {
        expect((await hr.patch(`/api/plans/${id}`, { status: bad })).status).toBe(400);
      }
      expect((await set(hr, id, "draft")).status).toBe(200);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });
});

describe("a completed (closed) plan is read-only for the employee and the manager", () => {
  // a person has one plan in progress at a time: Alex's own is put aside while these tests start others
  let putBack: () => Promise<void>;
  beforeAll(async () => {
    putBack = await stepAside(admin, await employeeIdByEmail(admin, USERS.alex));
  });
  afterAll(async () => {
    await putBack();
  });
  it("they can look at it and do nothing else; HR reopens it and they can work again", async () => {
    const res = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.alex),
      title: "Closed plan test",
      targetRole: "Lead",
      targetCompletionDate: "2027-12-31",
      goals: [{ title: "First goal" }],
    });
    const id = res.body.id as number;
    try {
      const goal = (await admin.get(`/api/plans/${id}`)).body.goals[0].id as number;
      await hr.patch(`/api/plans/${id}`, { status: "in_progress" });
      expect((await sarah.patch(`/api/plans/${id}`, { status: "completed" })).status).toBe(200);
      for (const c of [alex, sarah]) {
        const seen = await c.get(`/api/plans/${id}`);
        expect(seen.status).toBe(200);
        expect(seen.body.permissions).toEqual({
          canView: true,
          canUpdateProgress: false,
          canSignAsEmployee: false,
          canSignAsManager: false,
          canChangeStatus: false,
          canAddReview: false,
          canEditPlan: false,
          underReview: false,
          closed: true,
          needsReviewToEdit: false,
        });
        expect((await c.patch(`/api/goals/${goal}`, { status: "completed" })).status).toBe(403);
        expect((await c.post(`/api/plans/${id}/reviews`, review)).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { employeeSignoff: true })).status).toBe(403);
        expect((await c.patch(`/api/plans/${id}`, { managerSignoff: true })).status).toBe(403);
      }
      expect((await marcus.get(`/api/plans/${id}`)).status).toBe(403);
      expect((await alex.get<any[]>("/api/plans")).body.find((p) => p.id === id).permissions.closed).toBe(true);
      // HR and administrators still reach it, and reopening gives it back
      expect((await hr.patch(`/api/goals/${goal}`, { status: "in_progress" })).status).toBe(200);
      expect((await hr.patch(`/api/plans/${id}`, { status: "in_progress" })).status).toBe(200);
      expect((await alex.patch(`/api/goals/${goal}`, { status: "completed" })).status).toBe(200);
      expect((await sarah.post(`/api/plans/${id}/reviews`, review)).status).toBe(201);
    } finally {
      await hr.delete(`/api/plans/${id}`);
    }
  });
});
