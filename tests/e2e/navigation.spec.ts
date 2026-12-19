import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The sections (analytics, competency matrix, catalog, directory, administration) are for HR and administrators only,
// in their side navigation. "Development Plans" is for everyone: in the top bar for employees and managers, first
// item of the side navigation for HR and administrators.

const SECTIONS = ["analytics", "competencies", "catalog", "employees", "admin"];

async function open(page: import("@playwright/test").Page, email: string) {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto("/");
  await expect(page.getByTestId("nav-plans")).toBeVisible();
}

for (const [label, email] of [
  ["employee", USERS.alex],
  ["manager", USERS.sarah],
] as const) {
  test(`${label}: Development Plans and Profile in the bar; no section tabs`, async ({ page }) => {
    await open(page, email);
    for (const tab of SECTIONS) await expect(page.getByTestId(`nav-tab-${tab}`)).toHaveCount(0);
    // the button is inside the header's top row, not in a strip below it
    const box = await page.getByTestId("nav-plans").boundingBox();
    expect(box!.y).toBeLessThan(64);
    // and the header is just that one row (no second row of tabs)
    const header = await page.getByTestId("app-navbar").boundingBox();
    expect(header!.height).toBeLessThan(80);
  });
}

for (const [label, email] of [
  ["HR director", USERS.hr],
  ["administrator", USERS.admin],
] as const) {
  test(`${label}: side navigation with Development Plans and every section, no top navigation bar`, async ({ page }) => {
    await open(page, email);
    const sidebar = page.getByTestId("app-sidebar");
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId("app-navbar")).toHaveCount(0);
    // Administration is the administrator's alone
    const sections = email === USERS.hr ? SECTIONS.filter((s) => s !== "admin") : SECTIONS;
    for (const id of ["nav-plans", ...sections.map((s) => `nav-tab-${s}`)]) {
      await expect(sidebar.getByTestId(id)).toBeVisible();
    }
    if (email === USERS.hr) await expect(sidebar.getByTestId("nav-tab-admin")).toHaveCount(0);
    // a column on the left, the plans item first
    const side = (await sidebar.boundingBox())!;
    expect(side.x).toBe(0);
    expect(side.width).toBeGreaterThan(250);
    expect((await sidebar.getByTestId("nav-plans").boundingBox())!.y).toBeLessThan(
      (await sidebar.getByTestId("nav-tab-analytics").boundingBox())!.y,
    );
  });

  test(`${label}: the section tabs switch the view`, async ({ page }) => {
    await open(page, email);
    await page.getByTestId("nav-tab-employees").click();
    await expect(page.getByTestId("nav-tab-employees")).toHaveAttribute("aria-current", "page");
    await page.getByTestId("nav-plans").click();
    await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
  });
}

test("the TalentForge logo is shown in the bar and on the login page, and loads", async ({ page }) => {
  const loaded = (selector: string) =>
    page.locator(selector).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
  await page.goto("/login");
  await expect(page.locator('img[src="/logo-mark.png"]')).toBeVisible();
  expect(await loaded('img[src="/logo-mark.png"]')).toBe(true);
  for (const email of [USERS.alex, USERS.hr]) {
    await open(page, email);
    await expect(page.getByTestId("nav-brand").locator('img[src="/logo-mark.png"]')).toBeVisible();
    expect(await loaded('[data-testid="nav-brand"] img')).toBe(true);
  }
  expect((await page.request.get("/logo.png")).ok()).toBe(true);
  expect((await page.request.get("/icon.png")).ok()).toBe(true);
});

test("HR does not get Administration: not in the menu, and ?tab=admin opens the plans", async ({ page }) => {
  await open(page, USERS.hr);
  await page.goto("/?tab=admin");
  await expect(page.getByTestId("nav-tab-admin")).toHaveCount(0);
  await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("admin-subtabs")).toHaveCount(0);
});

test("clicking the logo and name goes back to the plans list from any section", async ({ page }) => {
  await open(page, USERS.admin);
  for (const tab of ["analytics", "competencies", "catalog", "employees", "admin"]) {
    await page.getByTestId(`nav-tab-${tab}`).click();
    await expect(page.getByTestId(`nav-tab-${tab}`)).toHaveAttribute("aria-current", "page");
    await page.getByTestId("nav-brand").click();
    await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId(`nav-tab-${tab}`)).not.toHaveAttribute("aria-current", "page");
  }
});

test("the logo also returns an employee to the plans list from the profile page", async ({ page }) => {
  await open(page, USERS.alex);
  await page.goto("/profile");
  await page.locator("a[href='/']").first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
});
