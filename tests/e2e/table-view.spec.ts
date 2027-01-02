import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Competency matrix, course catalog and the people directory can be seen as cards or as a table; the choice is
// remembered per list in the browser.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = async (page: Page) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } })).ok()).toBeTruthy();
};

const sections = [
  { tab: "competencies", toggle: "competencies-view", table: "competencies-table", row: "competency-row-" },
  { tab: "catalog", toggle: "courses-view", table: "courses-table", row: "course-row-" },
  { tab: "employees", toggle: "directory-view", table: "directory-table", row: "directory-row-" },
];

for (const s of sections) {
  test(`${s.tab}: cards, then a table, remembered after a reload`, async ({ page }) => {
    await signIn(page);
    await page.goto("/");
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("talentforge_view_")).forEach((k) => localStorage.removeItem(k)));
    await page.reload();
    await page.getByTestId(`nav-tab-${s.tab}`).click();

    // cards first
    await expect(page.getByTestId(`${s.toggle}-grid`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId(s.table)).toHaveCount(0);

    await page.getByTestId(`${s.toggle}-table`).click();
    const table = page.getByTestId(s.table);
    await expect(table).toBeVisible();
    await expect(page.getByTestId(`${s.toggle}-table`)).toHaveAttribute("aria-pressed", "true");
    expect(await table.locator("thead th").count()).toBeGreaterThanOrEqual(5);
    expect(await table.locator(`[data-testid^="${s.row}"]`).count()).toBeGreaterThan(0);

    // remembered
    await page.reload();
    await page.getByTestId(`nav-tab-${s.tab}`).click();
    await expect(page.getByTestId(s.table)).toBeVisible();

    // and back to the cards
    await page.getByTestId(`${s.toggle}-grid`).click();
    await expect(page.getByTestId(s.table)).toHaveCount(0);
  });
}

test("the table keeps the search and the actions", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByTestId("nav-tab-employees").click();
  await page.getByTestId("directory-view-table").click();
  const rows = page.locator('[data-testid^="directory-row-"]');
  await expect.poll(() => rows.count()).toBeGreaterThan(1); // the list comes from the server: wait for it before counting
  const all = await rows.count();
  await page.getByTestId("directory-search").fill("Alex");
  await expect(rows).toHaveCount(1);
  expect(all).toBeGreaterThan(1);
  // the CV button of the row opens the same dialog as on the card
  await rows.first().locator('[data-testid^="cv-"]').click();
  await expect(page.getByRole("dialog", { name: /Curriculum/ })).toBeVisible();

  await page.goto("/"); // the dialog covers the menu
  await page.getByTestId("nav-tab-catalog").click();
  await page.getByTestId("courses-view-table").click();
  await page.getByTestId("course-assign").first().click();
  await expect(page.getByTestId("assign-plan-select")).toBeVisible();
});

test("in the people table the name column is wide and the active plan column is narrow", async ({ page }) => {
  await signIn(page);
  await page.goto("/?tab=employees");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.setItem("talentforge_view_directory", "table"));
  await page.reload();
  await page.waitForLoadState("networkidle");

  const heads = page.getByTestId("directory-table").locator("thead th");
  const widths = await heads.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  // columns: name, department, level, manager, active plan, actions
  expect(widths[0]).toBeGreaterThanOrEqual(320);
  expect(widths[4]).toBeLessThanOrEqual(160);
  expect(widths[0]).toBeGreaterThan(widths[4] * 2);
});

test("the course table is compact: no hours and cost, skills on two columns, the button wraps", async ({ page }) => {
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/?tab=catalog");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.setItem("talentforge_view_courses", "table"));
  await page.reload();
  await page.waitForLoadState("networkidle");

  const table = page.getByTestId("courses-table");
  await expect(table).toBeVisible();
  const heads = (await table.locator("thead th").allTextContents()).map((h) => h.trim().toLowerCase());
  expect(heads).toHaveLength(6); // course, category, level, provider, skills, actions
  expect(heads.join("|")).not.toMatch(/hours|^ore\||\|ore\||costo|cost\b|durat|dur[ée]e|coste|kosten|dauer/);

  const row = table.locator("tbody tr").first();
  const skills = row.locator("[data-testid^='course-skills-']");
  expect(await skills.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
  const button = row.getByTestId("course-assign");
  const box = (await button.boundingBox())!;
  expect(box.width).toBeLessThan(140); // the text wraps onto two lines instead of one long button
  expect(box.height).toBeGreaterThan(30);
});
