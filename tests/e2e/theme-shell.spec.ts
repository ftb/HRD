import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Application shell of every role: navigation bar or side navigation, profile menu, color theme.

async function signIn(page: Page, email: string, path = "/") {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto(path);
  // employees and managers: navigation bar; HR and administrators: top bar next to the side navigation
  await expect(page.getByTestId("app-navbar").or(page.getByTestId("app-topbar"))).toBeVisible();
  await expect(page.getByTestId("nav-brand")).toBeVisible();
}
const scope = (page: Page) => page.getByTestId("theme-scope").first();
const bg = (page: Page, testId: string) => page.getByTestId(testId).evaluate((e) => getComputedStyle(e).backgroundColor);

test.describe("light device", () => {
  test.use({ colorScheme: "light" });

  test("starts from the device and the profile menu switches theme, remembered after a reload", async ({ page }) => {
    await signIn(page, USERS.alex);
    await expect(scope(page)).toHaveAttribute("data-theme", "system");
    const light = await bg(page, "page-header");

    await page.getByTestId("user-menu-button").click();
    await expect(page.getByTestId("theme-option-system")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("theme-option-dark").click();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");
    expect(await bg(page, "page-header")).not.toBe(light);

    await page.reload();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");
    await page.getByTestId("user-menu-button").click();
    await expect(page.getByTestId("theme-option-dark")).toHaveAttribute("aria-checked", "true");

    await page.getByTestId("theme-option-light").click();
    await expect(scope(page)).toHaveAttribute("data-theme", "light");
    expect(await bg(page, "page-header")).toBe(light);
  });

  test("HR: the choice applies to the side-navigation pages, is remembered and follows to the profile page", async ({ page }) => {
    await signIn(page, USERS.hr);
    const light = await bg(page, "app-topbar");
    await page.getByTestId("user-menu-button").click();
    await page.getByTestId("theme-option-dark").click();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");
    expect(await bg(page, "app-topbar")).toBe("rgb(31, 41, 55)");
    expect(await bg(page, "app-topbar")).not.toBe(light);

    await page.reload();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");

    await page.getByTestId("nav-tab-employees").click();
    await expect(page.getByTestId("directory-search")).toBeVisible();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");

    await page.getByTestId("user-menu-button").click();
    await page.getByTestId("user-menu").locator('a[href="/profile"]').click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");
  });

  test("the choice follows the person to the profile page", async ({ page }) => {
    await signIn(page, USERS.sarah);
    await page.getByTestId("user-menu-button").click();
    await page.getByTestId("theme-option-dark").click();
    await page.getByTestId("nav-profile").click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId("nav-profile")).toHaveAttribute("aria-current", "page");
  });
});

test.describe("dark device", () => {
  test.use({ colorScheme: "dark" });

  test("'system' is dark on a dark device, and an explicit light choice wins", async ({ page }) => {
    await signIn(page, USERS.alex);
    await expect(scope(page)).toHaveAttribute("data-theme", "system");
    const dark = await bg(page, "page-header");
    expect(dark).toBe("rgb(31, 41, 55)"); // gray-800, the panel color of the dark theme
    await page.getByTestId("user-menu-button").click();
    await page.getByTestId("theme-option-light").click();
    expect(await bg(page, "page-header")).toBe("rgb(255, 255, 255)");
  });

  test("HR and administrators get the theme choice and the dark theme too", async ({ page }) => {
    for (const email of [USERS.hr, USERS.admin]) {
      await page.context().clearCookies(); // each role starts from the device theme
      await signIn(page, email);
      await expect(scope(page)).toHaveAttribute("data-theme", "system");
      const dark = await bg(page, "app-topbar");
      await page.getByTestId("user-menu-button").click();
      await expect(page.getByTestId("theme-choice")).toBeVisible();
      await page.getByTestId("theme-option-light").click();
      await expect(scope(page)).toHaveAttribute("data-theme", "light");
      expect(await bg(page, "app-topbar")).not.toBe(dark);
      expect(await bg(page, "app-topbar")).toBe("rgb(255, 255, 255)");
    }
  });

  test("the CV preview stays a white sheet in the dark theme", async ({ page }) => {
    await signIn(page, USERS.alex, "/profile");
    await page.getByRole("button", { name: /preview|anteprima/i }).first().click();
    const sheet = page.locator('[data-theme="light"]').first();
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS("background-color", "rgb(255, 255, 255)");
    expect(await sheet.locator("h1, h2").first().evaluate((e) => getComputedStyle(e).color)).not.toBe("rgb(255, 255, 255)");
  });
});

test("the profile menu works from the keyboard", async ({ page }) => {
  await signIn(page, USERS.alex);
  const button = page.getByTestId("user-menu-button");
  await button.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("user-menu")).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("theme-option-system")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("user-menu")).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("clicking outside closes the profile menu", async ({ page }) => {
  await signIn(page, USERS.sarah);
  await page.getByTestId("user-menu-button").click();
  await expect(page.getByTestId("user-menu")).toBeVisible();
  await page.mouse.click(300, 600);
  await expect(page.getByTestId("user-menu")).toHaveCount(0);
});

test("sign out from the profile menu returns to the login page", async ({ page }) => {
  await signIn(page, USERS.alex);
  await page.getByTestId("user-menu-button").click();
  await page.getByTestId("user-menu-signout").click();
  await expect(page).toHaveURL(/\/login/);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("main menu opens and closes, holds the profile actions and the theme choice", async ({ page }) => {
    await signIn(page, USERS.alex);
    await expect(page.getByTestId("user-menu-button")).toBeHidden();
    const toggle = page.getByTestId("nav-mobile-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("nav-mobile-panel")).toBeVisible();

    await page.getByTestId("theme-option-dark").click();
    await expect(scope(page)).toHaveAttribute("data-theme", "dark");

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("nav-mobile-panel")).toHaveCount(0);

    // no horizontal scroll at phone width
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("login page follows the saved theme", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "hrd_theme", value: "dark", url: baseURL! }]);
  await page.goto("/login");
  await expect(scope(page)).toHaveAttribute("data-theme", "dark");
});
