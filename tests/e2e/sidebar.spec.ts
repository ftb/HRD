import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Layout of HR directors and administrators: fixed side navigation + top bar (drawer on phones).

async function signIn(page: Page, email: string, path = "/") {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto(path);
  await expect(page.getByTestId("app-topbar").or(page.getByTestId("app-navbar"))).toBeVisible();
}

for (const [label, email] of [
  ["HR director", USERS.hr],
  ["administrator", USERS.admin],
] as const) {
  test.describe(label, () => {
    test("the side navigation stays in place while the page scrolls, and the content starts to its right", async ({ page }) => {
      await signIn(page, email);
      const sidebar = page.getByTestId("app-sidebar");
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const side = (await sidebar.boundingBox())!;
      expect(side.y).toBe(0);
      expect(side.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
      const main = (await page.locator("main").first().boundingBox())!;
      expect(main.x).toBeGreaterThanOrEqual(side.width - 1);
    });

    test("choosing a section updates the item, the top bar and the content", async ({ page }) => {
      await signIn(page, email);
      const sidebar = page.getByTestId("app-sidebar");
      await sidebar.getByTestId("nav-tab-catalog").click();
      await expect(sidebar.getByTestId("nav-tab-catalog")).toHaveAttribute("aria-current", "page");
      await expect(sidebar.getByTestId("nav-plans")).not.toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId("current-section")).toHaveText(await sidebar.getByTestId("nav-tab-catalog").innerText());
    });

    test("the profile is reached from the profile menu only (no second entry in the side navigation), and the sections still work from the profile page", async ({ page }) => {
      await signIn(page, email);
      const sidebar = page.getByTestId("app-sidebar");
      await expect(sidebar.locator('a[href="/profile"]')).toHaveCount(0);
      await expect(sidebar.getByTestId("nav-profile")).toHaveCount(0);
      await page.getByTestId("user-menu-button").click();
      await page.getByTestId("user-menu").locator('a[href="/profile"]').click();
      await expect(page).toHaveURL(/\/profile$/);
      // same layout on the profile page, with the CV actions at the top
      await expect(sidebar).toBeVisible();
      await expect(sidebar.getByTestId("nav-plans")).not.toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await sidebar.getByTestId("nav-tab-employees").click();
      await expect(page).toHaveURL(/\/\?tab=employees$/);
      await expect(page.getByTestId("app-sidebar").getByTestId("nav-tab-employees")).toHaveAttribute("aria-current", "page");
    });

    test("a section can be opened directly with ?tab=", async ({ page }) => {
      // Administration is the administrator's: for HR the same address opens the plans
      await signIn(page, email, "/?tab=admin");
      if (email === USERS.admin) {
        await expect(page.getByTestId("app-sidebar").getByTestId("nav-tab-admin")).toHaveAttribute("aria-current", "page");
      } else {
        await expect(page.getByTestId("app-sidebar").getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
      }
      await signIn(page, email, "/?tab=analytics");
      await expect(page.getByTestId("app-sidebar").getByTestId("nav-tab-analytics")).toHaveAttribute("aria-current", "page");
      // an unknown value is ignored
      await page.goto("/?tab=nope");
      await expect(page.getByTestId("app-sidebar").getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
    });

    test("the new plan action is in the top bar and opens the wizard", async ({ page }) => {
      await signIn(page, email);
      await page.getByTestId("app-topbar").getByTestId("nav-new-plan").click();
      await expect(page.getByText("Create Human Resources Development Plan")).toBeVisible();
    });

    test("the profile menu in the top bar: name, theme choice, sign out", async ({ page }) => {
      await signIn(page, email);
      await page.getByTestId("user-menu-button").click();
      const menu = page.getByTestId("user-menu");
      await expect(menu).toBeVisible();
      await expect(page.getByTestId("theme-choice")).toBeVisible();
      await page.getByTestId("user-menu-signout").click();
      await expect(page).toHaveURL(/\/login/);
    });
  });
}

test("employees and managers do not get the side navigation, and ?tab= does nothing for them", async ({ page }) => {
  await signIn(page, USERS.alex, "/?tab=admin");
  await expect(page.getByTestId("app-navbar")).toBeVisible();
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);
  await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-tab-admin")).toHaveCount(0);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("drawer: opens as a dialog with focus inside, closes with Escape and returns the focus", async ({ page }) => {
    await signIn(page, USERS.hr);
    await expect(page.getByTestId("app-sidebar")).toBeHidden();
    const toggle = page.getByTestId("nav-mobile-toggle");
    await toggle.click();
    const drawer = page.getByTestId("nav-mobile-panel");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("role", "dialog");
    await expect(drawer).toHaveAttribute("aria-modal", "true");
    await expect(page.getByTestId("nav-mobile-close")).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(toggle).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  });

  test("drawer: Tab and Shift+Tab stay inside it", async ({ page }) => {
    await signIn(page, USERS.hr);
    await page.getByTestId("nav-mobile-toggle").click();
    const drawer = page.getByTestId("nav-mobile-panel");
    await page.keyboard.press("Shift+Tab");
    await expect(drawer.locator(":focus")).toHaveCount(1);
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      await expect(drawer.locator(":focus")).toHaveCount(1);
    }
  });

  test("drawer: a click on the dark backdrop closes it; choosing a section closes it and changes the view", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.getByTestId("nav-mobile-toggle").click();
    await page.mouse.click(385, 400); // right of the panel (it leaves 64px)
    await expect(page.getByTestId("nav-mobile-panel")).toHaveCount(0);

    await page.getByTestId("nav-mobile-toggle").click();
    await page.getByTestId("nav-m-tab-catalog").click();
    await expect(page.getByTestId("nav-mobile-panel")).toHaveCount(0);
    await expect(page.getByTestId("current-section")).toBeVisible();
  });

  test("no horizontal scroll, and the profile menu and new plan button stay reachable in the top bar", async ({ page }) => {
    await signIn(page, USERS.hr);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("nav-new-plan")).toBeVisible();
    await page.getByTestId("user-menu-button").click();
    await expect(page.getByTestId("user-menu")).toBeVisible();
    const box = (await page.getByTestId("user-menu").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});
