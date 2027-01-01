import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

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

test("a manager is offered only the steps he can make, and the course catalog says a plan in progress cannot take a course until it is under review", async ({ page }) => {
  const title = `Catalogo ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.alex);
    await page.request.patch(`/api/plans/${id}`, { data: { employeeSignoff: true } });
    await signIn(page, USERS.sarah);
    await page.request.patch(`/api/plans/${id}`, { data: { managerSignoff: true } });
    await openPlan(page, title);
    // the manager is offered the current status and the closing one, not the review
    const options = page.getByTestId("plan-status-select").locator("option");
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toHaveAttribute("value", "in_progress");
    await expect(options.nth(1)).toHaveAttribute("value", "completed");

    // HR: the catalog lists the plan with its status; while it is in progress choosing it says the course cannot be added
    await signIn(page, USERS.hr);
    const openPicker = async () => {
      await page.goto("/?tab=catalog");
      await page.getByTestId("course-assign").first().click();
      await expect(page.getByTestId("assign-plan-select")).toBeVisible();
    };
    const choose = async () => {
      const value = await page.getByTestId("assign-plan-select").locator("option", { hasText: title }).getAttribute("value");
      await page.getByTestId("assign-plan-select").selectOption(value!);
    };
    await openPicker();
    await expect(page.getByTestId("catalog-review-hint")).toBeVisible();
    await expect(page.getByTestId("assign-plan-select").locator("option", { hasText: title })).toContainText(/\(.+\)/);
    await choose();
    await expect(page.getByTestId("catalog-plan-blocked")).toBeVisible();
    await expect(page.getByRole("button", { name: /Confirm & Attach to Plan/ })).toBeDisabled();

    // under review: the warning is gone and the course can be attached
    expect((await page.request.patch(`/api/plans/${id}`, { data: { status: "under_review" } })).status()).toBe(200);
    await openPicker();
    await choose();
    await expect(page.getByTestId("catalog-plan-blocked")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Confirm & Attach to Plan/ })).toBeEnabled();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/plans/${id}/goals`) && r.request().method() === "POST" && r.ok()),
      page.getByRole("button", { name: /Confirm & Attach to Plan/ }).click(),
    ]);
  } finally {
    await deletePlan(page, id);
  }
});

test("a closed plan is reopened by HR, not by the manager; the status choices follow the sequence", async ({ page }) => {
  const title = `Chiuso ${Date.now()}`;
  const id = await createDraftPlan(page, title);
  try {
    await signIn(page, USERS.alex);
    await page.request.patch(`/api/plans/${id}`, { data: { employeeSignoff: true } });
    await signIn(page, USERS.sarah);
    await page.request.patch(`/api/plans/${id}`, { data: { managerSignoff: true } });

    // the manager closes the plan from the selector; then has nothing to choose
    await openPlan(page, title);
    await page.getByTestId("plan-status-select").selectOption("completed");
    await expect.poll(async () => (await (await page.request.get(`/api/plans/${id}`)).json()).status).toBe("completed");
    await openPlan(page, title);
    await expect(page.getByTestId("plan-status-select")).toBeDisabled();
    await expect(page.getByTestId("plan-reopen")).toHaveCount(0);

    // HR: from a closed plan only "in progress"; the banner offers to reopen it
    await signIn(page, USERS.hr);
    await openPlan(page, title);
    await expect(page.getByTestId("plan-status-select").locator("option")).toHaveCount(2);
    await expect(page.getByTestId("plan-review-start")).toHaveCount(0);
    await page.getByTestId("plan-reopen").click();
    await expect.poll(async () => (await (await page.request.get(`/api/plans/${id}`)).json()).status).toBe("in_progress");
    // now in progress: the selector offers completed and under review
    await expect(page.getByTestId("plan-status-select").locator("option")).toHaveCount(3);
    await expect(page.getByTestId("plan-review-start")).toBeVisible();
  } finally {
    await deletePlan(page, id);
  }
});
