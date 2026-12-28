import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { setModules } from "./modules-helper";

// Optional modules: 1:1 meetings and recognitions are off until the administrator switches them on.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

// the menu is the top bar on some pages and the side bar on others (nav-… or nav-tab-…)
const nav = (page: Page, id: "one-to-one" | "recognitions") => page.locator(`[data-testid="nav-${id}"], [data-testid="nav-tab-${id}"]`);

const openSettings = async (page: Page) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "GET"),
    page.getByTestId("nav-tab-admin").click(),
  ]);
  await page.getByRole("button", { name: /Impostazioni Sistema|System Settings/ }).first().click();
  await expect(page.getByTestId("admin-modules-section")).toBeVisible();
};

test("off by default: no menu entries and the pages say the section is not enabled", async ({ page }) => {
  await setModules(page, { oneToOne: false, recognitions: false });
  await signIn(page, USERS.alex);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(nav(page, "one-to-one")).toHaveCount(0);
  await expect(nav(page, "recognitions")).toHaveCount(0);

  await page.goto("/one-to-one");
  await expect(page.getByTestId("module-disabled")).toBeVisible();
  await page.goto("/recognitions");
  await expect(page.getByTestId("module-disabled")).toBeVisible();
});

test("the administrator switches them on from the settings, and each one appears in the menu", async ({ page }) => {
  await setModules(page, { oneToOne: false, recognitions: false });
  await signIn(page, USERS.admin);
  await openSettings(page);
  await expect(page.getByTestId("admin-module-one-to-one")).not.toBeChecked();
  await expect(page.getByTestId("admin-module-recognitions")).not.toBeChecked();

  await page.getByTestId("admin-module-one-to-one").check();
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "PATCH"),
    page.getByTestId("admin-settings-save").click(),
  ]);
  await expect(nav(page, "one-to-one")).toBeVisible();
  await expect(nav(page, "recognitions")).toHaveCount(0);

  await page.goto("/one-to-one");
  await expect(page.getByTestId("module-disabled")).toHaveCount(0);

  // a person signing in afterwards sees the one that is on, and still not the other
  await signIn(page, USERS.alex);
  await page.goto("/");
  await expect(nav(page, "one-to-one")).toBeVisible();
  await expect(nav(page, "recognitions")).toHaveCount(0);
});

test("Administration is always the last entry of the side menu, with the optional modules on or off", async ({ page }) => {
  for (const on of [true, false]) {
    await setModules(page, { oneToOne: on, recognitions: on });
    await signIn(page, USERS.admin);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const entries = page.getByTestId("app-sidebar").locator("nav ul ul li a");
    const last = entries.last();
    await expect(last).toHaveAttribute("data-testid", "nav-tab-admin");
    // the optional pages, when on, sit before it
    await expect(page.getByTestId("app-sidebar").locator('[data-testid="nav-one-to-one"], [data-testid="nav-tab-one-to-one"], [data-testid="nav-recognitions"], [data-testid="nav-tab-recognitions"]')).toHaveCount(on ? 2 : 0);
  }
  await setModules(page, { oneToOne: false, recognitions: false });
});

test("HR cannot reach the settings: no Administration in the menu", async ({ page }) => {
  await setModules(page, { oneToOne: false, recognitions: false });
  await signIn(page, USERS.hr);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("nav-tab-admin")).toHaveCount(0);
  await expect(nav(page, "recognitions")).toHaveCount(0);
});
