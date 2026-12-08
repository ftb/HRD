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
    for (const id of ["nav-plans", ...SECTIONS.map((s) => `nav-tab-${s}`)]) {
      await expect(sidebar.getByTestId(id)).toBeVisible();
    }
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

test("clicking the logo and name goes back to the plans list from any section", async ({ page }) => {
  await open(page, USERS.hr);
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
