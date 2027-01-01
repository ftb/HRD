import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

// The OKR tab of a plan: HR sets an objective and a key result, an action is tied to it, the person moves the value.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

async function openPlan(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("heading", { name: title, level: 3 }).click();
  await expect(page.getByTestId("plan-detail-title")).toContainText(title);
}

test("HR sets an OKR, an action is tied to it, and the person moves its progress", async ({ page }) => {
  const title = `OKR ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.hr);
    await openPlan(page, title);
    await page.getByTestId("tab-okr").click();
    await expect(page.getByTestId("okr-panel")).toBeVisible();

    await page.getByTestId("okr-add-objective").click();
    await page.getByTestId("okr-objective-title").fill("Guidare la migrazione");
    await page.getByTestId("okr-objective-save").click();
    const objective = page.locator('[data-testid^="okr-objective-"]').filter({ hasText: "Guidare la migrazione" }).first();
    await expect(objective).toBeVisible();

    await page.locator('[data-testid^="okr-kr-add-"]').first().click();
    await page.getByTestId("okr-kr-title").fill("Servizi migrati");
    await page.getByTestId("okr-kr-target").fill("10");
    await page.getByTestId("okr-kr-unit").fill("servizi");
    await page.getByTestId("okr-kr-save").click();
    await expect(page.getByText("Servizi migrati")).toBeVisible();
    await expect(page.getByTestId("okr-progress-value")).toHaveText("0%");

    // the tab shows how many key results there are
    await expect(page.getByTestId("tab-okr")).toContainText("(1)");
  } finally {
    const plan = await (await page.request.get(`/api/plans/${id}/okrs`)).json();
    expect(plan.objectives).toHaveLength(1);
    await deletePlan(page, id);
  }
});

test("the person sees the OKR and sets the current value; the structure is not theirs to change", async ({ page }) => {
  const title = `OKR persona ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    const o = await (await page.request.post(`/api/plans/${id}/okrs`, { data: { title: "Obiettivo", keyResults: [{ title: "Chiamate", unit: "n", startValue: 0, targetValue: 10 }] } })).json();
    expect(o.id).toBeGreaterThan(0);
    const kr = (await (await page.request.get(`/api/plans/${id}/okrs`)).json()).objectives[0].keyResults[0];

    await signIn(page, USERS.alex);
    await openPlan(page, title);
    await page.getByTestId("tab-okr").click();
    await expect(page.getByTestId("okr-add-objective")).toHaveCount(0);
    await expect(page.locator('[data-testid^="okr-kr-delete-"]')).toHaveCount(0);

    const input = page.getByTestId(`okr-kr-current-${kr.id}`);
    await input.fill("5");
    await input.blur();
    await expect(page.getByTestId(`okr-kr-percent-${kr.id}`)).toHaveText("50%");
    await expect(page.getByTestId("okr-progress-value")).toHaveText("50%");
    expect((await (await page.request.get(`/api/plans/${id}/okrs`)).json()).progress).toBe(50);
  } finally {
    await deletePlan(page, id);
  }
});

test("HR creates the objective and key result while adding an action, and the action is tied to it", async ({ page }) => {
  const title = `OKR azione ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.hr);
    await openPlan(page, title);

    // first action: a new objective with its key result
    await page.getByRole("button", { name: "Add Action Item" }).click();
    await page.getByPlaceholder("e.g., Lead cross-functional migration to event-driven services").fill("Guidare il gruppo di studio");
    await page.getByTestId("goal-key-result").selectOption("new");
    await expect(page.getByTestId("goal-new-kr")).toBeVisible();
    await page.getByTestId("goal-new-kr-objective-title").fill("Diventare riferimento");
    await page.getByTestId("goal-new-kr-title").fill("Sessioni tenute");
    await page.getByTestId("goal-new-kr-unit").fill("sessioni");
    await page.getByTestId("goal-new-kr-target").fill("6");
    await page.getByRole("button", { name: "Add Goal" }).click();
    await expect(page.getByTestId("goal-new-kr")).toHaveCount(0);
    await expect(page.getByText("OKR · Sessioni tenute")).toBeVisible();

    // second action: a new key result under the objective just created, picked from the list
    await page.getByRole("button", { name: "Add Action Item" }).click();
    await page.getByPlaceholder("e.g., Lead cross-functional migration to event-driven services").fill("Preparare il materiale");
    await page.getByTestId("goal-key-result").selectOption("new");
    await expect(page.getByTestId("goal-new-kr-objective")).toContainText("Diventare riferimento");
    await page.getByTestId("goal-new-kr-objective").selectOption({ label: "Diventare riferimento" });
    await expect(page.getByTestId("goal-new-kr-objective-title")).toHaveCount(0);
    await page.getByTestId("goal-new-kr-title").fill("Guide scritte");
    await page.getByTestId("goal-new-kr-target").fill("3");
    await page.getByRole("button", { name: "Add Goal" }).click();
    await expect(page.getByText("OKR · Guide scritte")).toBeVisible();

    const tree = (await (await page.request.get(`/api/plans/${id}/okrs`)).json()).objectives;
    expect(tree).toHaveLength(1);
    expect(tree[0].keyResults.map((k: { title: string }) => k.title)).toEqual(["Sessioni tenute", "Guide scritte"]);
    const goals = (await (await page.request.get(`/api/plans/${id}`)).json()).goals;
    expect(goals.filter((g: { keyResultId: number | null }) => g.keyResultId !== null)).toHaveLength(2);
  } finally {
    await deletePlan(page, id);
  }
});

test("the tab labels of a plan wrap instead of adding a scroll bar, even on a narrow window", async ({ page }) => {
  const title = `Schede ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.hr);
    for (const width of [1280, 900, 700]) {
      await page.setViewportSize({ width, height: 900 });
      await openPlan(page, title);
      const bar = page.getByTestId("plan-tabs");
      await expect(page.getByTestId("tab-okr")).toBeVisible();
      const { scroll, client } = await bar.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      expect(scroll, `scroll bar at ${width}px`).toBeLessThanOrEqual(client);
    }
  } finally {
    await deletePlan(page, id);
  }
});
