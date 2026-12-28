import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, stepAside } from "./helpers";

/** OKR of a plan: who sees and changes what, progress, the link from the goals, and what happens as the plan moves on. */

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client;
let alexId: number;
let putBack: () => Promise<void>;

afterAll(async () => {
  await putBack?.();
});

async function newPlan(): Promise<number> {
  const res = await hr.post("/api/plans", {
    employeeId: alexId,
    title: `Piano OKR ${Math.random().toString(36).slice(2, 7)}`,
    targetRole: "Tech Lead",
    startDate: "2026-01-01",
    targetCompletionDate: "2027-12-31",
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

const okrs = async (who: Client, plan: number) => (await who.get(`/api/plans/${plan}/okrs`)).body;

async function startPlan(plan: number) {
  expect((await alex.patch(`/api/plans/${plan}`, { employeeSignoff: true })).status).toBe(200);
  expect((await sarah.patch(`/api/plans/${plan}`, { managerSignoff: true })).status).toBe(200);
}

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  // a person has one plan in progress at a time: put Alex's own aside while the tests start others
  putBack = await stepAside(admin, alexId);
});

describe("objectives and key results", () => {
  it("HR sets them in a draft; the person and the manager see them, somebody else's manager does not", async () => {
    const plan = await newPlan();
    const created = await hr.post(`/api/plans/${plan}/okrs`, {
      title: "Guidare la migrazione",
      description: "Portare i servizi sul nuovo stack",
      keyResults: [
        { title: "Servizi migrati", unit: "servizi", startValue: 0, targetValue: 10 },
        { title: "Incidenti in produzione", unit: "incidenti", startValue: 8, targetValue: 0 },
      ],
    });
    expect(created.status).toBe(201);

    for (const who of [alex, sarah, hr, admin]) {
      const data = await okrs(who, plan);
      expect(data.objectives).toHaveLength(1);
      expect(data.objectives[0].keyResults).toHaveLength(2);
      expect(data.progress).toBe(0);
    }
    expect((await marcus.get(`/api/plans/${plan}/okrs`)).status).toBe(403);
    expect((await new Client().get(`/api/plans/${plan}/okrs`)).status).toBe(401);
    expect((await hr.get("/api/plans/999999/okrs")).status).toBe(404);
    await hr.delete(`/api/plans/${plan}`);
  });

  it("only HR and administrators change the structure; the person and the manager cannot", async () => {
    const plan = await newPlan();
    for (const who of [alex, sarah, marcus]) {
      expect((await who.post(`/api/plans/${plan}/okrs`, { title: "No" })).status).toBe(403);
    }
    const objective = (await hr.post(`/api/plans/${plan}/okrs`, { title: "Obiettivo" })).body;
    expect((await alex.patch(`/api/okrs/${objective.id}`, { title: "Cambio" })).status).toBe(403);
    expect((await alex.delete(`/api/okrs/${objective.id}`)).status).toBe(403);
    expect((await alex.post(`/api/okrs/${objective.id}/key-results`, { title: "x", targetValue: 5 })).status).toBe(403);
    expect((await admin.post(`/api/okrs/${objective.id}/key-results`, { title: "Dall'amministratore", targetValue: 5 })).status).toBe(201);
    expect((await hr.patch(`/api/okrs/${objective.id}`, { title: "Obiettivo cambiato" })).body.title).toBe("Obiettivo cambiato");
    await hr.delete(`/api/plans/${plan}`);
  });

  it("checks what it is given", async () => {
    const plan = await newPlan();
    expect((await hr.post(`/api/plans/${plan}/okrs`, { title: "" })).status).toBe(400);
    expect((await hr.post(`/api/plans/${plan}/okrs`, { title: "x".repeat(201) })).status).toBe(400);
    const objective = (await hr.post(`/api/plans/${plan}/okrs`, { title: "Valido" })).body;
    for (const bad of [{ title: "k" }, { title: "k", targetValue: "abc" }, { title: "k", startValue: 3, targetValue: 3 }, { title: "", targetValue: 3 }]) {
      const res = await hr.post(`/api/okrs/${objective.id}/key-results`, bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await hr.post(`/api/plans/${plan}/okrs`, { title: "t", keyResults: [{ title: "k", targetValue: 1, startValue: 1 }] })).status).toBe(400);
    expect((await hr.patch(`/api/key-results/999999`, { currentValue: 1 })).status).toBe(404);
    expect((await hr.patch(`/api/okrs/abc`, { title: "x" })).status).toBe(400);
    await hr.delete(`/api/plans/${plan}`);
  });
});

describe("progress", () => {
  it("is moved by the current value, which the person and the manager can set; the structure stays out of their reach", async () => {
    const plan = await newPlan();
    const objective = (
      await hr.post(`/api/plans/${plan}/okrs`, {
        title: "Obiettivo",
        keyResults: [
          { title: "Su", unit: "n", startValue: 0, targetValue: 10 },
          { title: "Giù", unit: "giorni", startValue: 12, targetValue: 4 },
        ],
      })
    ).body;
    const [up, down] = (await okrs(hr, plan)).objectives[0].keyResults;
    expect(objective.id).toBeGreaterThan(0);

    expect((await alex.patch(`/api/key-results/${up.id}`, { currentValue: 5 })).status).toBe(200);
    expect((await sarah.patch(`/api/key-results/${down.id}`, { currentValue: 8 })).status).toBe(200);
    let data = await okrs(alex, plan);
    expect(data.objectives[0].keyResults.map((k: any) => k.progress)).toEqual([50, 50]);
    expect(data.objectives[0].progress).toBe(50);
    expect(data.progress).toBe(50);

    // beyond the target it stops at 100; the value is kept as it was given
    await alex.patch(`/api/key-results/${up.id}`, { currentValue: 15 });
    data = await okrs(alex, plan);
    expect(data.objectives[0].keyResults[0]).toMatchObject({ currentValue: 15, progress: 100 });

    // the structure is the plan's: not for the person, the manager or another manager
    for (const body of [{ targetValue: 3 }, { title: "Altro" }, { startValue: 1 }, { unit: "x" }]) {
      expect((await alex.patch(`/api/key-results/${up.id}`, body)).status, JSON.stringify(body)).toBe(403);
      expect((await sarah.patch(`/api/key-results/${up.id}`, body)).status).toBe(403);
    }
    expect((await marcus.patch(`/api/key-results/${up.id}`, { currentValue: 1 })).status).toBe(403);
    expect((await alex.delete(`/api/key-results/${up.id}`)).status).toBe(403);
    expect((await alex.patch(`/api/key-results/${up.id}`, {})).status).toBe(400);
    expect((await alex.patch(`/api/key-results/${up.id}`, { currentValue: "abc" })).status).toBe(400);

    // HR changes the target and the progress follows
    expect((await hr.patch(`/api/key-results/${up.id}`, { targetValue: 30 })).status).toBe(200);
    expect((await okrs(hr, plan)).objectives[0].keyResults[0].progress).toBe(50);
    await hr.delete(`/api/plans/${plan}`);
  });
});

describe("the goals of the plan", () => {
  it("can point at a key result of the same plan, and the link is dropped with the key result", async () => {
    const plan = await newPlan();
    const other = await newPlan();
    const objective = (await hr.post(`/api/plans/${plan}/okrs`, { title: "O", keyResults: [{ title: "K", targetValue: 5 }] })).body;
    const otherObjective = (await hr.post(`/api/plans/${other}/okrs`, { title: "Altro", keyResults: [{ title: "Altrui", targetValue: 5 }] })).body;
    expect(objective.id).toBeGreaterThan(0);
    expect(otherObjective.id).toBeGreaterThan(0);
    const kr = (await okrs(hr, plan)).objectives[0].keyResults[0];
    const foreign = (await okrs(hr, other)).objectives[0].keyResults[0];

    const linked = await hr.post(`/api/plans/${plan}/goals`, { title: "Azione collegata", keyResultId: kr.id });
    expect(linked.status).toBe(201);
    expect(linked.body.keyResultId).toBe(kr.id);
    expect((await hr.post(`/api/plans/${plan}/goals`, { title: "Di un altro piano", keyResultId: foreign.id })).status).toBe(400);
    expect((await hr.post(`/api/plans/${plan}/goals`, { title: "Strano", keyResultId: "uno" })).status).toBe(400);
    const free = (await hr.post(`/api/plans/${plan}/goals`, { title: "Libera" })).body;
    expect(free.keyResultId).toBeNull();

    expect((await hr.patch(`/api/goals/${free.id}`, { keyResultId: kr.id })).body.keyResultId).toBe(kr.id);
    expect((await hr.patch(`/api/goals/${free.id}`, { keyResultId: foreign.id })).status).toBe(400);
    expect((await alex.patch(`/api/goals/${free.id}`, { keyResultId: null })).status).toBe(403);
    expect((await hr.patch(`/api/goals/${free.id}`, { keyResultId: null })).body.keyResultId).toBeNull();

    // deleting the key result leaves the goal, unlinked
    expect((await hr.delete(`/api/key-results/${kr.id}`)).status).toBe(200);
    const plans = (await hr.get(`/api/plans/${plan}`)).body;
    expect(plans.goals.find((g: any) => g.id === linked.body.id).keyResultId).toBeNull();
    // deleting the plan takes its OKR with it
    expect((await hr.delete(`/api/plans/${plan}`)).status).toBe(200);
    expect((await hr.get(`/api/plans/${plan}/okrs`)).status).toBe(404);
    await hr.delete(`/api/plans/${other}`);
  });

  it("can create the objective and key result together with the goal, or add a key result to an objective of the plan", async () => {
    const plan = await newPlan();
    const other = await newPlan();
    const foreignObjective = (await hr.post(`/api/plans/${other}/okrs`, { title: "Altrui", keyResults: [{ title: "K", targetValue: 5 }] })).body;

    // new objective + new key result
    const first = await hr.post(`/api/plans/${plan}/goals`, {
      title: "Con OKR nuovo",
      newKeyResult: { objectiveTitle: "Crescere", title: "Corsi seguiti", unit: "corsi", startValue: 0, targetValue: 4 },
    });
    expect(first.status).toBe(201);
    const tree = (await okrs(hr, plan)).objectives;
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe("Crescere");
    expect(tree[0].keyResults).toHaveLength(1);
    expect(tree[0].keyResults[0]).toMatchObject({ title: "Corsi seguiti", unit: "corsi", startValue: 0, targetValue: 4, currentValue: 0 });
    expect(first.body.keyResultId).toBe(tree[0].keyResults[0].id);

    // new key result under the objective just created
    const second = await hr.post(`/api/plans/${plan}/goals`, {
      title: "Sotto obiettivo esistente",
      newKeyResult: { objectiveId: tree[0].id, title: "Mentoring", targetValue: 10 },
    });
    expect(second.status).toBe(201);
    const after = (await okrs(hr, plan)).objectives;
    expect(after).toHaveLength(1);
    expect(after[0].keyResults.map((k: any) => k.title)).toEqual(["Corsi seguiti", "Mentoring"]);
    expect(second.body.keyResultId).toBe(after[0].keyResults[1].id);

    // nothing is written when something is wrong: no goal, no objective, no key result
    const goalsBefore = (await hr.get(`/api/plans/${plan}`)).body.goals.length;
    const bad = [
      { objectiveTitle: "X", title: "", targetValue: 3 },
      { objectiveTitle: "X", title: "K", startValue: 2, targetValue: 2 },
      { objectiveTitle: "X", title: "K" },
      { objectiveTitle: "", title: "K", targetValue: 3 },
      { title: "K", targetValue: 3 },
      { objectiveTitle: "X", objectiveId: tree[0].id, title: "K", targetValue: 3 },
      { objectiveId: foreignObjective.id, title: "K", targetValue: 3 },
      { objectiveId: "uno", title: "K", targetValue: 3 },
    ];
    for (const newKeyResult of bad) {
      const res = await hr.post(`/api/plans/${plan}/goals`, { title: "Non creata", newKeyResult });
      expect(res.status, JSON.stringify(newKeyResult)).toBe(400);
    }
    const both = await hr.post(`/api/plans/${plan}/goals`, { title: "Non creata", keyResultId: after[0].keyResults[0].id, newKeyResult: { objectiveTitle: "X", title: "K", targetValue: 3 } });
    expect(both.status).toBe(400);
    expect(both.body.code).toBe("key_result_invalid");
    expect((await hr.get(`/api/plans/${plan}`)).body.goals.length).toBe(goalsBefore);
    expect((await okrs(hr, plan)).objectives).toHaveLength(1);

    // the same rules as the goal itself: people cannot add goals, so they cannot add OKR this way either
    expect((await alex.post(`/api/plans/${plan}/goals`, { title: "No", newKeyResult: { objectiveTitle: "X", title: "K", targetValue: 3 } })).status).toBe(403);
    expect((await okrs(hr, plan)).objectives).toHaveLength(1);

    await hr.delete(`/api/plans/${plan}`);
    await hr.delete(`/api/plans/${other}`);
  });

  it("deleting an objective removes its key results", async () => {
    const plan = await newPlan();
    const o = (await hr.post(`/api/plans/${plan}/okrs`, { title: "O", keyResults: [{ title: "K", targetValue: 5 }] })).body;
    const kr = (await okrs(hr, plan)).objectives[0].keyResults[0];
    expect((await hr.delete(`/api/okrs/${o.id}`)).status).toBe(200);
    expect((await okrs(hr, plan)).objectives).toEqual([]);
    expect((await hr.patch(`/api/key-results/${kr.id}`, { currentValue: 1 })).status).toBe(404);
    await hr.delete(`/api/plans/${plan}`);
  });
});

describe("as the plan moves on", () => {
  it("a started plan: the structure needs the review, the values stay open to the person; under review or closed they are read only", async () => {
    const plan = await newPlan();
    await hr.post(`/api/plans/${plan}/okrs`, { title: "O", keyResults: [{ title: "K", targetValue: 10 }] });
    const kr = (await okrs(hr, plan)).objectives[0].keyResults[0];
    await startPlan(plan);

    // started: HR needs the review for the structure (409); the person sets the value
    expect((await hr.post(`/api/plans/${plan}/okrs`, { title: "Nuovo" })).status).toBe(409);
    expect((await hr.patch(`/api/key-results/${kr.id}`, { targetValue: 20 })).status).toBe(409);
    expect((await alex.patch(`/api/key-results/${kr.id}`, { currentValue: 4 })).status).toBe(200);

    // under review: HR changes the structure, the person and the manager only look
    expect((await hr.patch(`/api/plans/${plan}`, { status: "under_review" })).status).toBe(200);
    expect((await hr.patch(`/api/key-results/${kr.id}`, { targetValue: 20 })).status).toBe(200);
    expect((await hr.post(`/api/plans/${plan}/okrs`, { title: "Nuovo" })).status).toBe(201);
    expect((await alex.patch(`/api/key-results/${kr.id}`, { currentValue: 6 })).status).toBe(403);
    expect((await sarah.patch(`/api/key-results/${kr.id}`, { currentValue: 6 })).status).toBe(403);
    expect((await alex.get(`/api/plans/${plan}/okrs`)).body.canUpdateValues).toBe(false);
    expect((await hr.patch(`/api/plans/${plan}`, { status: "in_progress" })).status).toBe(200);

    // closed: read only for the person and the manager, HR can still set a value
    expect((await sarah.patch(`/api/plans/${plan}`, { status: "completed" })).status).toBe(200);
    expect((await alex.patch(`/api/key-results/${kr.id}`, { currentValue: 7 })).status).toBe(403);
    expect((await hr.patch(`/api/key-results/${kr.id}`, { currentValue: 7 })).status).toBe(200);
    expect((await alex.get(`/api/plans/${plan}/okrs`)).status).toBe(200);
    await hr.patch(`/api/plans/${plan}`, { status: "in_progress" });
    await hr.delete(`/api/plans/${plan}`);
  });
});
