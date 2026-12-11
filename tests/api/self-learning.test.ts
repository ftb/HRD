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

  it("need a valid type, a web link and sensible lengths", async () => {
    const cases: [object, string][] = [
      [{}, "resource_type_required"],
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

    // from another category to self-learning, the type must come with it
    expect((await hr.patch(url, { frameworkCategory: "self_learning" })).body.code).toBe("resource_type_required");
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
