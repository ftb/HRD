import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

// A plan can hold self-learning initiatives: a book, film, video or podcast, with its author/channel and link.

test("HR adds a self-learning initiative to a plan and it shows with its resource and link", async ({ page }) => {
  const id = await createDraftPlan(page, "Self-learning e2e plan");
  try {
    await page.goto("/");
    await page.getByRole("heading", { name: "Self-learning e2e plan", level: 3 }).click();
    await expect(page.getByTestId("goals-count-self")).toContainText("0");

    await page.getByRole("button", { name: /add action item/i }).click();
    await page.getByPlaceholder(/lead cross-functional/i).fill("Leggere Thinking, Fast and Slow");
    await expect(page.getByTestId("self-learning-fields")).toHaveCount(0);
    await page.getByRole("combobox").filter({ has: page.locator('option[value="self_learning"]') }).selectOption("self_learning");
    await expect(page.getByTestId("self-learning-fields")).toBeVisible();
    await page.getByTestId("goal-resource-type").selectOption("podcast");
    await page.getByTestId("goal-resource-creator").fill("HBR IdeaCast");
    await page.getByTestId("goal-resource-url").fill("https://example.org/podcast/42");
    await page.getByRole("button", { name: /add goal/i }).click();

    await expect(page.getByTestId("goals-count-self")).toContainText("1");
    await page.getByTestId("goal-filter-self").click();
    const card = page.getByTestId("goal-resource");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("HBR IdeaCast");
    const link = page.getByTestId("goal-resource-link");
    await expect(link).toHaveAttribute("href", "https://example.org/podcast/42");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);

    const plan = await (await page.request.get(`/api/plans/${id}`)).json();
    expect(plan.goals.find((g: any) => g.frameworkCategory === "self_learning")).toMatchObject({
      resourceType: "podcast",
      resourceCreator: "HBR IdeaCast",
      resourceUrl: "https://example.org/podcast/42",
    });
  } finally {
    await deletePlan(page, id);
  }
});

test("the statistics page counts self-learning initiatives by type", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  const api = await (await page.request.get("/api/analytics")).json();
  await page.goto("/?tab=analytics");
  await expect(page.getByTestId("stat-self-learning")).toBeVisible();
  await expect(page.getByTestId("stat-self-learning-summary")).toContainText(String(api.frameworkStats.selfLearning.total));
});
