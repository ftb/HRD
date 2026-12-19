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

test("HR can switch them too", async ({ page }) => {
  await setModules(page, { oneToOne: false, recognitions: false });
  await signIn(page, USERS.hr);
  await openSettings(page);
  await page.getByTestId("admin-module-recognitions").check();
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "PATCH" && r.ok()),
    page.getByTestId("admin-settings-save").click(),
  ]);
  await expect(nav(page, "recognitions")).toBeVisible();
});
