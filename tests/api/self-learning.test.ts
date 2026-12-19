import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

/** Self-learning initiatives of a plan: books, films, videos and podcasts. */

let admin: Client, hr: Client, alex: Client;
let planId: number;

const goalsOf = async () => (await admin.get(`/api/plans/${planId}`)).body.goals as any[];
const add = (body: object) => hr.post(`/api/plans/${planId}/goals`, { title: "Self-learning test", ...body });

beforeAll(async () => {
  await reseed();
  [admin, hr, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.alex].map(loginAs));
  const created = await hr.post("/api/plans", {
    employeeId: await employeeIdByEmail(admin, USERS.david),
    title: "Self-learning plan",
    targetRole: "Lead",
    targetCompletionDate: "2027-06-30",
  });
  expect(created.status).toBe(201);
  planId = created.body.id;
});

describe("self-learning initiatives", () => {
  it("can be added for each type of resource, with author/channel and link", async () => {
    const cases = [
      { resourceType: "book", resourceCreator: "Daniel Kahneman", resourceUrl: "" },
      { resourceType: "film", resourceCreator: "Ron Howard", resourceUrl: "" },
      { resourceType: "video", resourceCreator: "TED", resourceUrl: "https://www.youtube.com/watch?v=abc" },
      { resourceType: "podcast", resourceCreator: "HBR IdeaCast", resourceUrl: "https://example.org/podcast/42" },
    ];
    for (const c of cases) {
      const res = await add({ frameworkCategory: "self_learning", ...c });
      expect(res.status, c.resourceType).toBe(201);
      expect(res.body).toMatchObject({
        frameworkCategory: "self_learning",
        resourceType: c.resourceType,
        resourceCreator: c.resourceCreator,
        resourceUrl: c.resourceUrl || null,
      });
    }
    const listed = (await goalsOf()).filter((g) => g.frameworkCategory === "self_learning");
    expect(listed.map((g) => g.resourceType).sort()).toEqual(["book", "film", "podcast", "video"]);
  });

  it("may leave the type, author/channel and link out; what is given must be valid", async () => {
    const bare = await add({ frameworkCategory: "self_learning" });
    expect(bare.status).toBe(201);
    expect(bare.body).toMatchObject({ frameworkCategory: "self_learning", resourceType: null, resourceCreator: null, resourceUrl: null });

    const cases: [object, string][] = [
      [{ resourceType: "magazine" }, "resource_type_invalid"],
      [{ resourceType: "video", resourceUrl: "javascript:alert(1)" }, "resource_url_invalid"],
      [{ resourceType: "video", resourceUrl: "ftp://example.org/x" }, "resource_url_invalid"],
      [{ resourceType: "book", resourceCreator: "x".repeat(301) }, "resource_too_long"],
    ];
    for (const [extra, code] of cases) {
      const res = await add({ frameworkCategory: "self_learning", ...extra });
      expect(res.status, code).toBe(400);
      expect(res.body.code).toBe(code);
    }
    const unknown = await add({ frameworkCategory: "nope" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.code).toBe("category_invalid");
  });

  it("other categories keep no resource, even if one is sent", async () => {
    const res = await add({ frameworkCategory: "formal_10", resourceType: "book", resourceUrl: "https://example.org" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ resourceType: null, resourceCreator: null, resourceUrl: null });
  });

  it("can be edited, and lose the resource when the category changes", async () => {
    const created = (await add({ frameworkCategory: "self_learning", resourceType: "book", resourceCreator: "A. Author" })).body;
    const url = `/api/goals/${created.id}`;

    const edited = await hr.patch(url, { resourceType: "podcast", resourceUrl: "https://example.org/ep1" });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ resourceType: "podcast", resourceCreator: "A. Author", resourceUrl: "https://example.org/ep1" });

    expect((await hr.patch(url, { resourceType: "tape" })).body.code).toBe("resource_type_invalid");
    expect((await hr.patch(url, { resourceUrl: "javascript:1" })).body.code).toBe("resource_url_invalid");
    expect((await hr.patch(url, { frameworkCategory: "nope" })).body.code).toBe("category_invalid");

    const moved = await hr.patch(url, { frameworkCategory: "social_20" });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ frameworkCategory: "social_20", resourceType: null, resourceCreator: null, resourceUrl: null });

    // back to self-learning, with or without a type
    const bare = await hr.patch(url, { frameworkCategory: "self_learning" });
    expect(bare.body).toMatchObject({ frameworkCategory: "self_learning", resourceType: null });
    const back = await hr.patch(url, { frameworkCategory: "self_learning", resourceType: "film" });
    expect(back.body).toMatchObject({ frameworkCategory: "self_learning", resourceType: "film" });
  });

  it("only administrators and HR add them; the person can still mark progress", async () => {
    const own = await loginAs(USERS.david);
    expect((await own.post(`/api/plans/${planId}/goals`, { title: "x", frameworkCategory: "self_learning", resourceType: "book" })).status).toBe(403);
    expect((await alex.post(`/api/plans/${planId}/goals`, { title: "x", frameworkCategory: "self_learning", resourceType: "book" })).status).toBe(403);

    const goal = (await goalsOf()).find((g) => g.frameworkCategory === "self_learning");
    expect((await own.patch(`/api/goals/${goal.id}`, { status: "in_progress" })).status).toBe(200);
    expect((await own.patch(`/api/goals/${goal.id}`, { resourceUrl: "https://example.org" })).status).toBe(403);
    expect((await goalsOf()).find((g) => g.id === goal.id).resourceType).toBe(goal.resourceType); // progress left the resource alone
  });

  it("show in the statistics by type", async () => {
    const { frameworkStats } = (await admin.get("/api/analytics")).body;
    expect(frameworkStats.selfLearning.total).toBeGreaterThanOrEqual(5);
    expect(frameworkStats.selfLearning.byType.book).toBeGreaterThanOrEqual(1);
    expect(frameworkStats.selfLearning.byType.podcast).toBeGreaterThanOrEqual(1);
    expect(frameworkStats.selfLearning.completed).toBeGreaterThanOrEqual(0);
    // the 70-20-10 shares do not count them
    expect(Object.keys(frameworkStats).sort()).toEqual(["experiential", "formal", "selfLearning", "social"]);
  });
});

describe("self-learning in plan models (blueprints)", () => {
  const blueprint = (goals: unknown) => ({
    name: "Self-learning model",
    targetRole: "Lead",
    departmentName: "Engineering & Tech",
    goals,
  });
  let bpId: number;

  it("keep self-learning goals, with the resource optional", async () => {
    const res = await admin.post("/api/admin/blueprints", blueprint([
      { title: "Hands-on project", frameworkCategory: "experiential_70" },
      { title: "Read about leadership", frameworkCategory: "self_learning" },
      { title: "Watch a talk", frameworkCategory: "self_learning", resourceType: "video", resourceCreator: "TED", resourceUrl: "https://www.youtube.com/watch?v=abc" },
    ]));
    expect(res.status).toBe(201);
    bpId = res.body.id;
    const listed = (await hr.get("/api/admin/blueprints")).body.find((b: any) => b.id === bpId);
    expect(listed.goals[1]).toMatchObject({ frameworkCategory: "self_learning", resourceType: null, resourceCreator: null, resourceUrl: null });
    expect(listed.goals[2]).toMatchObject({ resourceType: "video", resourceCreator: "TED", resourceUrl: "https://www.youtube.com/watch?v=abc" });
    expect(listed.goals[0].resourceType).toBeUndefined();
  });

  it("refuse an unknown type or a link that is not a web page, naming the goal", async () => {
    const bad = await admin.post("/api/admin/blueprints", blueprint([{ title: "ok" }, { title: "x", frameworkCategory: "self_learning", resourceType: "tape" }]));
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: "resource_type_invalid", goalIndex: 1 });
    const bad2 = await admin.patch(`/api/admin/blueprints/${bpId}`, { goals: [{ title: "x", frameworkCategory: "self_learning", resourceUrl: "javascript:alert(1)" }] });
    expect(bad2.status).toBe(400);
    expect(bad2.body.code).toBe("resource_url_invalid");
    expect((await admin.post("/api/admin/blueprints", blueprint([{ title: "x", frameworkCategory: "nope" }]))).body.code).toBe("category_invalid");
    expect((await admin.post("/api/admin/blueprints", blueprint("not json"))).body.code).toBe("goals_invalid");
  });

  it("can be edited, also with the goals sent as JSON text", async () => {
    const edited = await admin.patch(`/api/admin/blueprints/${bpId}`, {
      goals: JSON.stringify([{ title: "A book", frameworkCategory: "self_learning", resourceType: "book" }]),
    });
    expect(edited.status).toBe(200);
    expect(edited.body.goals).toEqual([{ title: "A book", frameworkCategory: "self_learning", resourceType: "book", resourceCreator: null, resourceUrl: null }]);
    expect((await admin.patch(`/api/admin/blueprints/${bpId}`, { name: "Renamed" })).body.goals).toHaveLength(1); // goals untouched
  });

  it("carry their self-learning goals into the plan made from them", async () => {
    const goals = [
      { title: "Read something", frameworkCategory: "self_learning" },
      { title: "A podcast", frameworkCategory: "self_learning", resourceType: "podcast", resourceCreator: "HBR IdeaCast" },
      { title: "A course", frameworkCategory: "formal_10", resourceType: "book" },
    ];
    const plan = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.priya),
      title: "From a model",
      targetRole: "Lead",
      targetCompletionDate: "2027-06-30",
      goals,
    });
    expect(plan.status).toBe(201);
    try {
      const made = (await admin.get(`/api/plans/${plan.body.id}`)).body.goals as any[];
      expect(made).toHaveLength(3);
      expect(made.find((g) => g.title === "Read something")).toMatchObject({ frameworkCategory: "self_learning", resourceType: null });
      expect(made.find((g) => g.title === "A podcast")).toMatchObject({ resourceType: "podcast", resourceCreator: "HBR IdeaCast" });
      expect(made.find((g) => g.title === "A course")).toMatchObject({ frameworkCategory: "formal_10", resourceType: null });
    } finally {
      await hr.delete(`/api/plans/${plan.body.id}`);
    }
  });

  it("a plan with an invalid starter goal is not created at all", async () => {
    const before = (await admin.get("/api/plans")).body.length;
    const res = await hr.post("/api/plans", {
      employeeId: await employeeIdByEmail(admin, USERS.priya),
      title: "Should not exist",
      targetRole: "Lead",
      targetCompletionDate: "2027-06-30",
      goals: [{ title: "x", frameworkCategory: "self_learning", resourceUrl: "javascript:1" }],
    });
    expect(res.status).toBe(400);
    expect(res.body.goalIndex).toBe(0);
    expect((await admin.get("/api/plans")).body.length).toBe(before);
  });
});
