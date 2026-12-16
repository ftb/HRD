import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";

// A started plan is modified by HR and administrators only while it is under review; in that state the employee and
// the manager can only look at it.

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

test("HR puts a started plan under review from the plan, modifies it, and ends the review", async ({ page }) => {
  const title = `Revisione ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.alex);
    await page.request.patch(`/api/plans/${id}`, { data: { employeeSignoff: true } });
    await signIn(page, USERS.sarah);
    await page.request.patch(`/api/plans/${id}`, { data: { managerSignoff: true } });

    await signIn(page, USERS.hr);
    await openPlan(page, title);
    // started: the plan cannot be modified yet, and the way to do it is offered
    await expect(page.getByTestId("plan-review-banner")).toBeVisible();
    await expect(page.getByTestId("plan-review-end")).toHaveCount(0);
    await page.getByTestId("plan-review-start").click();
    await expect(page.getByTestId("plan-review-end")).toBeVisible();
    await expect(page.getByTestId("plan-review-start")).toHaveCount(0);
    expect((await (await page.request.get(`/api/plans/${id}`)).json()).status).toBe("under_review");

    // modification works now
    expect((await page.request.patch(`/api/plans/${id}`, { data: { budgetAllocated: 3210 } })).status()).toBe(200);

    await page.getByTestId("plan-review-end").click();
    await expect(page.getByTestId("plan-review-start")).toBeVisible();
    expect((await page.request.patch(`/api/plans/${id}`, { data: { budgetAllocated: 1 } })).status()).toBe(409);
    expect((await (await page.request.get(`/api/plans/${id}`)).json()).budgetAllocated).toBe(3210);
  } finally {
    await deletePlan(page, id);
  }
});

test("under review the employee and the manager see the notice and can do nothing", async ({ page }) => {
  const title = `Solo lettura ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.alex);
    await page.request.patch(`/api/plans/${id}`, { data: { employeeSignoff: true } });
    await signIn(page, USERS.sarah);
    await page.request.patch(`/api/plans/${id}`, { data: { managerSignoff: true } });
    await signIn(page, USERS.hr);
    expect((await page.request.patch(`/api/plans/${id}`, { data: { status: "under_review" } })).status()).toBe(200);

    for (const email of [USERS.alex, USERS.sarah]) {
      await signIn(page, email);
      await openPlan(page, title);
      await expect(page.getByTestId("plan-review-banner")).toBeVisible();
      await expect(page.getByTestId("plan-review-start")).toHaveCount(0);
      await expect(page.getByTestId("plan-review-end")).toHaveCount(0);
      await expect(page.getByTestId("plan-status-select")).toBeDisabled();
      await expect(page.getByTestId("manager-sign")).toBeDisabled();
      await expect(page.getByTestId("employee-sign")).toBeDisabled();
    }
  } finally {
    await deletePlan(page, id);
  }
});

test("a manager cannot choose the review state, and the course catalog offers only plans that can be modified", async ({ page }) => {
  const title = `Catalogo ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.alex);
    await page.request.patch(`/api/plans/${id}`, { data: { employeeSignoff: true } });
    await signIn(page, USERS.sarah);
    await page.request.patch(`/api/plans/${id}`, { data: { managerSignoff: true } });
    await openPlan(page, title);
    await expect(page.getByTestId("plan-status-select")).toBeEnabled();
    await expect(page.getByTestId("plan-status-select").locator('option[value="under_review"]')).toBeDisabled();
    await expect(page.getByTestId("plan-status-select").locator('option[value="completed"]')).toBeEnabled();

    // HR: the catalog lists the plan only once it is under review
    await signIn(page, USERS.hr);
    const listed = async () => {
      await page.goto("/?tab=catalog");
      await page.getByTestId("course-assign").first().click();
      return page.getByTestId("assign-plan-select").locator("option").allTextContents();
    };
    expect((await listed()).some((o) => o.includes(title))).toBe(false);
    await expect(page.getByTestId("catalog-review-hint")).toBeVisible();
    expect((await page.request.patch(`/api/plans/${id}`, { data: { status: "under_review" } })).status()).toBe(200);
    expect((await listed()).some((o) => o.includes(title))).toBe(true);
  } finally {
    await deletePlan(page, id);
  }
});
