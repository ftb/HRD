import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Plan models (blueprints) can hold self-learning goals; the book/film/video/podcast details are optional.

test("a self-learning goal of a plan model: pick the category, details optional, saved with the model", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  const created = await page.request.post("/api/admin/blueprints", {
    data: { name: "E2E self-learning model", targetRole: "Lead", departmentName: "Engineering & Tech", goals: [{ title: "Read a book" }] },
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).id as number;
  try {
    await page.goto("/?tab=admin");
    await page.getByTestId(`bp-edit-${id}`).click();

    await expect(page.getByTestId("bp-self-learning-0")).toHaveCount(0);
    await page.getByTestId("bp-goal-category-0").selectOption("self_learning");
    await expect(page.getByTestId("bp-self-learning-0")).toBeVisible();

    // nothing is required: first save with no details
    await page.getByTestId("bp-save").click();
    await expect.poll(async () => (await (await page.request.get("/api/admin/blueprints")).json()).find((b: any) => b.id === id).goals[0].frameworkCategory).toBe("self_learning");
    let goal = (await (await page.request.get("/api/admin/blueprints")).json()).find((b: any) => b.id === id).goals[0];
    expect(goal).toMatchObject({ resourceType: null, resourceCreator: null, resourceUrl: null });

    // then with details
    await page.getByTestId(`bp-edit-${id}`).click();
    await page.getByTestId("bp-resource-type-0").selectOption("book");
    await page.getByTestId("bp-resource-creator-0").fill("Daniel Kahneman");
    await page.getByTestId("bp-save").click();
    await expect
      .poll(async () => (await (await page.request.get("/api/admin/blueprints")).json()).find((b: any) => b.id === id).goals[0].resourceType)
      .toBe("book");
    goal = (await (await page.request.get("/api/admin/blueprints")).json()).find((b: any) => b.id === id).goals[0];
    expect(goal).toMatchObject({ resourceCreator: "Daniel Kahneman", resourceUrl: null });
  } finally {
    await page.request.delete(`/api/admin/blueprints/${id}`);
  }
});
