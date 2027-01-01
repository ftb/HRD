import { expect, test, Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

/**
 * The buttons on the plan screens must match what the API allows for each role
 * (the rules live in src/lib/plan-permissions.ts and are tested in tests/api/plans.test.ts).
 * The UI language follows the user's preference, so controls are found by title/attributes, not by text.
 */

const PLAN_TITLE = "Buttons e2e plan";

const createPlan = (page: Page) => createDraftPlan(page, PLAN_TITLE);

async function openPlan(page: Page, email: string) {
  await page.context().clearCookies();
  const login = await page.request.post("/api/auth/login", {
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  await page.goto("/");
  // The plans list lives in the second tab for people who also have the "my plan" tab first.
  const plansTab = page.getByRole("button", {
    name: /Piani di Sviluppo|Development Plans/i,
  });
  if (await plansTab.count()) await plansTab.first().click();
  await page.getByRole("heading", { name: PLAN_TITLE, level: 3 }).click();
  await page.getByTestId("employee-sign").waitFor();
}

const statusSelect = (page: Page) => page.locator("select").last();
const managerSign = (page: Page) => page.getByTestId("manager-sign");
const employeeSign = (page: Page) => page.getByTestId("employee-sign");
const progressToggles = (page: Page) =>
  page.locator("button[title^='Click to mark']");
const reviewsTab = (page: Page) =>
  page.locator("button", { hasText: /\(\d+\)$/ }).nth(2);

test.describe("header", () => {
  test("has no role switcher, role label, language/profile button, demo-data button or Laravel tab", async ({
    page,
  }) => {
    await page.request.post("/api/auth/login", {
      data: { email: USERS.alex, password: PASSWORD },
    });
    await page.goto("/");
    await expect(page.locator("button[title^='View as']")).toHaveCount(0);
    await expect(page.getByText(/Laravel/i)).toHaveCount(0);
    await expect(
      page.getByText(/Carica Dati Demo|Load Demo Data|Demo Data/i),
    ).toHaveCount(0);
    // no welcome strip under the bar: the profile link is one item of the bar, the switch-account link lives only in the menu
    await expect(page.getByTestId("nav-profile")).toHaveCount(1);
    await expect(page.locator("a[href='/login']")).toHaveCount(0);
    await page.getByTestId("user-menu-button").click();
    await expect(
      page.getByTestId("user-menu").locator("a[href='/profile']"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("user-menu").locator("a[href='/login']"),
    ).toHaveCount(1); // switch account
  });
});

test.describe("employee", () => {
  test("can sign as employee and update progress, nothing else", async ({
    page,
  }) => {
    const id = await createPlan(page);
    try {
      await openPlan(page, USERS.alex);

      await expect(statusSelect(page)).toBeDisabled();
      await expect(managerSign(page)).toBeDisabled();
      await expect(employeeSign(page)).toBeEnabled();
      for (const toggle of await progressToggles(page).all())
        await expect(toggle).toBeEnabled();
      await expect(
        page.locator("button[title*='elete'], button[title*='emove']"),
      ).toHaveCount(0);

      await reviewsTab(page).click();
      await expect(page.getByText("Log New Review")).toHaveCount(0);
    } finally {
      await deletePlan(page, id);
    }
  });

  test("the employee's signature button really saves, once, and then stays signed", async ({
    page,
  }) => {
    const id = await createPlan(page);
    try {
      await openPlan(page, USERS.alex);
      const button = employeeSign(page);
      const before = await button.innerText();
      page.once("dialog", (d) => d.accept());
      await button.click();
      await expect(button).not.toHaveText(before);
      await expect(button).toBeDisabled(); // final: no way to take it back
    } finally {
      await deletePlan(page, id);
    }
  });
});

test.describe("manager", () => {
  test("on a direct report: manager signature, status and reviews yes; employee signature and plan editing no", async ({
    page,
  }) => {
    const id = await createPlan(page);
    try {
      await openPlan(page, USERS.sarah);

      await expect(statusSelect(page)).toBeEnabled();
      await expect(managerSign(page)).toBeEnabled();
      await expect(employeeSign(page)).toBeDisabled();
      for (const toggle of await progressToggles(page).all())
        await expect(toggle).toBeEnabled();
      await expect(
        page.locator("button[title*='elete'], button[title*='emove']"),
      ).toHaveCount(0);

      await reviewsTab(page).click();
      await expect(page.getByText("Log New Review")).toBeVisible();
    } finally {
      await deletePlan(page, id);
    }
  });
});

for (const [label, email] of [
  ["HR director", USERS.hr],
  ["administrator", USERS.admin],
] as const) {
  test.describe(label, () => {
    test("sees every plan and all controls are available", async ({ page }) => {
      const id = await createPlan(page);
      try {
        await openPlan(page, email);
        await expect
          .poll(() => page.locator("h3").count())
          .toBeGreaterThanOrEqual(6);
        await expect(statusSelect(page)).toBeEnabled();
        await expect(managerSign(page)).toBeEnabled();
        await expect(employeeSign(page)).toBeEnabled();
        expect(
          await page
            .locator("button[title*='elete'], button[title*='emove']")
            .count(),
        ).toBeGreaterThan(0);

        await reviewsTab(page).click();
        await expect(page.getByText("Log New Review")).toBeVisible();
      } finally {
        await deletePlan(page, id);
      }
    });
  });
}
