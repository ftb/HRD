import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Active switch and validity dates of the catalog entries: set in Administration, shown as a label, filtered by the
// selector of the lists, and an entry not in use cannot be added to a plan from the course catalog.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

test("the administrator takes a competency out of use with the switch and the dates, and the list filter follows", async ({ page }) => {
  await signIn(page, USERS.admin);
  const created = await page.request.post("/api/competencies", { data: { name: "Validity e2e competency", category: "Technical", description: "e2e" } });
  expect(created.status()).toBe(201);
  const id = (await created.json()).id as number;

  try {
    await page.goto("/?tab=admin");
    await page.waitForLoadState("networkidle");
    await page.getByTestId("admin-subtabs").getByRole("button").nth(2).click(); // blueprints, targets, competencies, ..
    await page.getByTestId("admin-search").fill("Validity e2e competency");
    await expect(page.getByTestId(`comp-edit-${id}`)).toBeVisible();
    await expect(page.getByTestId(`validity-badge-comp-${id}`)).toHaveCount(0);

    // switch off and save: the label appears
    await page.getByTestId(`comp-edit-${id}`).click();
    await expect(page.getByTestId("validity-active")).toBeChecked();
    await page.getByTestId("validity-active").uncheck();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/competencies/${id}`) && r.request().method() === "PATCH" && r.ok()),
      page.getByTestId("comp-save").click(),
    ]);
    await expect(page.getByTestId(`validity-badge-comp-${id}`)).toHaveAttribute("data-status", "inactive");

    // the selector of the list
    await page.getByTestId("validity-filter").selectOption("in_use");
    await expect(page.getByTestId(`comp-edit-${id}`)).toHaveCount(0);
    await page.getByTestId("validity-filter").selectOption("not_in_use");
    await expect(page.getByTestId(`comp-edit-${id}`)).toBeVisible();

    // switched on again with an end day in the past: expired
    await page.getByTestId(`comp-edit-${id}`).click();
    await page.getByTestId("validity-active").check();
    await page.getByTestId("validity-to").fill("2020-01-31");
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/competencies/${id}`) && r.request().method() === "PATCH" && r.ok()),
      page.getByTestId("comp-save").click(),
    ]);
    await expect(page.getByTestId(`validity-badge-comp-${id}`)).toHaveAttribute("data-status", "expired");

    // the dates are kept when the form is opened again
    await page.getByTestId(`comp-edit-${id}`).click();
    await expect(page.getByTestId("validity-to")).toHaveValue("2020-01-31");
  } finally {
    await signIn(page, USERS.admin);
    await page.request.delete(`/api/competencies/${id}`);
  }
});

test("a course not in use is labelled in the catalog and cannot be added to a plan", async ({ page }) => {
  await signIn(page, USERS.admin);
  const created = await page.request.post("/api/courses", {
    data: { title: "Validity e2e course", provider: "Acme", validFrom: "2099-01-01" },
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).id as number;

  try {
    await signIn(page, USERS.hr);
    await page.goto("/?tab=catalog");
    await page.waitForLoadState("networkidle");
    const row = page.getByTestId(`course-row-${id}`);
    // the table view is the one with row ids; switch to it when the page opens on cards
    if (!(await row.count())) await page.getByTestId("courses-view").getByRole("button").last().click();
    await expect(row).toBeVisible();
    await expect(page.getByTestId(`validity-badge-course-${id}`)).toHaveAttribute("data-status", "scheduled");
    await expect(row.getByTestId("course-assign")).toBeDisabled();
  } finally {
    await signIn(page, USERS.admin);
    await page.request.delete(`/api/courses/${id}`);
  }
});
