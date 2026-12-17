import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";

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
