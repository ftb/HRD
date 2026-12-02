import { expect, test, Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

/**
 * The buttons on the plan screens must match what the API allows for each role
 * (the rules live in src/lib/plan-permissions.ts and are tested in tests/api/plans.test.ts).
 * The UI language follows the user's preference, so controls are found by title/attributes, not by text.
 */

async function openFirstPlan(page: Page, email: string) {
  const login = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  await page.goto("/");
  // The plans list lives in the second tab for people who also have the "my plan" tab first.
  const plansTab = page.getByRole("button", { name: /Piani di Sviluppo|Development Plans/i });
  if (await plansTab.count()) await plansTab.first().click();
  await page.locator("h3").first().click();
  await page.locator("button[title*='toggle'], button[title*='Only the']").first().waitFor();
}

const statusSelect = (page: Page) => page.locator("select").last();
const managerSign = (page: Page) => page.locator("button[title*='anager approval'], button[title*='sign as manager']").first();
const employeeSign = (page: Page) => page.locator("button[title*='mployee signoff'], button[title*='sign as employee']").first();
const progressToggles = (page: Page) => page.locator("button[title^='Click to mark']");
const reviewsTab = (page: Page) => page.locator("button", { hasText: /\(\d+\)$/ }).nth(2);

test.describe("header", () => {
  test("has no role switcher, role label, language/profile button, demo-data button or Laravel tab", async ({ page }) => {
    await page.request.post("/api/auth/login", { data: { email: USERS.alex, password: PASSWORD } });
    await page.goto("/");
    await expect(page.locator("button[title^='View as']")).toHaveCount(0);
    await expect(page.getByText(/Laravel/i)).toHaveCount(0);
    await expect(page.getByText(/Carica Dati Demo|Load Demo Data|Demo Data/i)).toHaveCount(0);
    // no dark welcome strip under the header: no "logged in as" line, no profile / switch-account links outside the menu
    await expect(page.locator("a[href='/profile'], a[href='/login']")).toHaveCount(0);
    // the profile link lives only inside the user menu, not as a button in the header
    await expect(page.locator("header a[href='/profile']")).toHaveCount(0);
    await page.locator("header button", { hasText: /Alex Rivera/ }).first().click();
    await expect(page.locator("header a[href='/profile']")).toHaveCount(1);
    await expect(page.locator("header a[href='/login']")).toHaveCount(1); // switch account
  });
});

test.describe("employee", () => {
  test("sees one plan; can sign as employee and update progress, nothing else", async ({ page }) => {
    await openFirstPlan(page, USERS.alex);

    await expect(statusSelect(page)).toBeDisabled();
    await expect(managerSign(page)).toBeDisabled();
    await expect(employeeSign(page)).toBeEnabled();
    for (const toggle of await progressToggles(page).all()) await expect(toggle).toBeEnabled();
    await expect(page.locator("button[title*='elete'], button[title*='emove']")).toHaveCount(0);

    await reviewsTab(page).click();
    await expect(page.getByText("Log New Review")).toHaveCount(0);
  });

  test("the employee's signature button really saves", async ({ page }) => {
    await openFirstPlan(page, USERS.alex);
    const label = employeeSign(page);
    const before = await label.innerText();
    await label.click();
    await expect(label).not.toHaveText(before);
    await label.click(); // restore
    await expect(label).toHaveText(before);
  });
});

test.describe("manager", () => {
  test("on a direct report: manager signature, status and reviews yes; employee signature and plan editing no", async ({ page }) => {
    await openFirstPlan(page, USERS.sarah);

    await expect(statusSelect(page)).toBeEnabled();
    await expect(managerSign(page)).toBeEnabled();
    await expect(employeeSign(page)).toBeDisabled();
    for (const toggle of await progressToggles(page).all()) await expect(toggle).toBeEnabled();
    await expect(page.locator("button[title*='elete'], button[title*='emove']")).toHaveCount(0);

    await reviewsTab(page).click();
    await expect(page.getByText("Log New Review")).toBeVisible();
  });
});

for (const [label, email] of [
  ["HR director", USERS.hr],
  ["administrator", USERS.admin],
] as const) {
  test.describe(label, () => {
    test("sees every plan and all controls are available", async ({ page }) => {
      await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
      await page.goto("/");
      const plansTab = page.getByRole("button", { name: /Piani di Sviluppo|Development Plans/i });
      if (await plansTab.count()) await plansTab.first().click();
      await expect.poll(() => page.locator("h3").count()).toBeGreaterThanOrEqual(6);

      await openFirstPlan(page, email);
      await expect(statusSelect(page)).toBeEnabled();
      await expect(managerSign(page)).toBeEnabled();
      await expect(employeeSign(page)).toBeEnabled();
      expect(await page.locator("button[title*='elete'], button[title*='emove']").count()).toBeGreaterThan(0);

      await reviewsTab(page).click();
      await expect(page.getByText("Log New Review")).toBeVisible();
    });
  });
}
