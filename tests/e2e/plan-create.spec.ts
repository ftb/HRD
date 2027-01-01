import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { deletePlan } from "./plan-fixture";

// The new-plan dialog: four things are needed (person, role, title, dates), the rest is optional.

test.use({ viewport: { width: 1280, height: 900 } });

async function openDialog(page: Page) {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/");
  await page.getByTestId("app-topbar").getByTestId("nav-new-plan").click();
  await expect(page.getByTestId("create-plan-dialog")).toBeVisible();
}

async function pickPerson(page: Page, search: string) {
  await page.getByTestId("plan-employee-search").fill(search);
  await page.getByTestId("plan-employee-option").first().click();
  await expect(page.getByTestId("plan-employee-selected")).toBeVisible();
}

/** The plans matching `match`, read back from the API (the body of the POST answer is not readable once the page has moved on). */
async function plansWhere(page: Page, match: (p: { id: number; startDate: string; targetRole: string; employeeName: string }) => boolean) {
  const plans = (await (await page.request.get("/api/plans")).json()) as { id: number; startDate: string; targetRole: string; employeeName: string }[];
  return plans.filter(match);
}

test("the dialog starts empty: no person, no sample data, details closed", async ({ page }) => {
  await openDialog(page);
  await expect(page.getByTestId("plan-employee-search")).toBeFocused();
  await expect(page.getByTestId("plan-employee-selected")).toHaveCount(0);
  await expect(page.getByTestId("plan-title")).toHaveValue("");
  await expect(page.getByTestId("plan-target-role")).toHaveValue("");
  await expect(page.getByTestId("plan-template")).toHaveValue("");
  await expect(page.getByTestId("plan-end-date")).toHaveValue("");
  await expect(page.getByTestId("plan-more-details")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#plan-mentor")).toBeHidden();
  await expect(page.locator("#plan-mentor")).toHaveValue("");
  await expect(page.locator("#plan-budget")).toHaveValue("");
});

test("the person is found by typing, with the keyboard or the mouse, and can be changed", async ({ page }) => {
  await openDialog(page);
  const search = page.getByTestId("plan-employee-search");

  await search.fill("RIVERA"); // not case sensitive
  await expect(page.getByTestId("plan-employee-option")).toHaveCount(1);
  await expect(page.getByTestId("plan-employee-option")).toContainText("Alex Rivera");

  await search.fill("nessuno-con-questo-nome");
  await expect(page.getByTestId("plan-employee-option")).toHaveCount(0);

  await search.fill("a");
  expect(await page.getByTestId("plan-employee-option").count()).toBeLessThanOrEqual(8);
  await search.fill("priya");
  await expect(page.getByTestId("plan-employee-option")).toHaveCount(1);
  await search.press("ArrowDown"); // one match: stays on it
  await search.press("Enter");
  await expect(page.getByTestId("plan-employee-selected")).toContainText("Priya Patel");

  // Enter straight after typing does not take an older result: it waits for the search to answer
  await page.getByTestId("plan-employee-change").click();
  await search.fill("alex");
  await search.press("Enter");
  await expect(page.getByTestId("plan-employee-selected")).toContainText("Alex Rivera");

  await page.getByTestId("plan-employee-change").click();
  await expect(page.getByTestId("plan-employee-selected")).toHaveCount(0);
  await expect(search).toBeVisible();
});

test("the end date can be set with the 6 months, 12 months and end of year shortcuts", async ({ page }) => {
  await openDialog(page);
  await page.getByTestId("plan-start-date").fill("2026-08-31");
  await page.getByTestId("plan-range-6").click();
  await expect(page.getByTestId("plan-end-date")).toHaveValue("2027-02-28");
  await page.getByTestId("plan-range-12").click();
  await expect(page.getByTestId("plan-end-date")).toHaveValue("2027-08-31");
  await page.getByTestId("plan-range-year-end").click();
  await expect(page.getByTestId("plan-end-date")).toHaveValue("2026-12-31");
});

test("the title is proposed from the person and the role until it is edited", async ({ page }) => {
  await openDialog(page);
  await pickPerson(page, "alex");
  await page.getByTestId("plan-target-role").fill("Staff Engineer");
  await expect(page.getByTestId("plan-title")).toHaveValue("Staff Engineer – Alex Rivera");
  await page.getByTestId("plan-title").fill("Il mio titolo");
  await page.getByTestId("plan-target-role").fill("Principal");
  await expect(page.getByTestId("plan-title")).toHaveValue("Il mio titolo");
});

test("errors are shown in the dialog, in words, and nothing is sent", async ({ page }) => {
  await openDialog(page);
  let posted = 0;
  page.on("request", (r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/plans" && posted++);
  await page.getByTestId("plan-target-role").fill("Staff Engineer");
  await page.getByTestId("plan-title").fill("Senza persona");
  await page.getByTestId("plan-range-12").click();
  await page.getByTestId("create-plan-submit").click();
  await expect(page.getByTestId("create-plan-error")).toBeVisible();
  expect(posted).toBe(0);
});

test("a blueprint fills in the role and the details, adds its actions, and never overwrites what was typed", async ({ page }) => {
  await openDialog(page);
  await pickPerson(page, "alex");
  const options = page.getByTestId("plan-template").locator("option");
  expect(await options.count()).toBeGreaterThan(1); // "no template" and the seeded blueprints

  await page.getByTestId("plan-template").selectOption({ index: 1 });
  const role = await page.getByTestId("plan-target-role").inputValue();
  expect(role).not.toBe("");
  await expect(page.getByTestId("plan-include-goals")).toBeChecked();
  await expect(page.getByTestId("plan-title")).toHaveValue(/ – Alex Rivera$/);

  // the person's own words win over a later blueprint
  await page.getByTestId("plan-target-role").fill("Ruolo scelto da me");
  await page.getByTestId("plan-template").selectOption({ index: 2 });
  await expect(page.getByTestId("plan-target-role")).toHaveValue("Ruolo scelto da me");

  // and with the template removed nothing is added
  await page.getByTestId("plan-template").selectOption("");
  await expect(page.getByTestId("plan-include-goals")).toHaveCount(0);
});

test("creating a plan from a blueprint: the plan has the person, the dates, a period and the actions", async ({ page }) => {
  await openDialog(page);
  await pickPerson(page, "alex");
  await page.getByTestId("plan-template").selectOption({ index: 1 });
  await page.getByTestId("plan-start-date").fill("2031-01-15");
  await page.getByTestId("plan-range-12").click();
  const title = await page.getByTestId("plan-title").inputValue();

  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/plans");
  await page.getByTestId("create-plan-submit").click();
  expect((await created).status()).toBe(201);
  const mine = await plansWhere(page, (p) => p.startDate === "2031-01-15" && p.employeeName === "Alex Rivera");
  try {
    expect(mine).toHaveLength(1);
    await expect(page.getByTestId("create-plan-dialog")).toHaveCount(0);
    const plan = await (await page.request.get(`/api/plans/${mine[0].id}`)).json();
    expect(plan.title).toBe(title);
    expect(plan.employeeName).toBe("Alex Rivera");
    expect(plan.startDate).toBe("2031-01-15");
    expect(plan.targetCompletionDate).toBe("2032-01-15");
    expect(plan.period).toMatch(/2031/);
    expect(plan.goals.length).toBeGreaterThan(0);
    expect(plan.goals.every((g: { status: string }) => g.status === "not_started")).toBe(true);
  } finally {
    for (const p of mine) await deletePlan(page, p.id);
  }
});

test("without a blueprint the optional details can be added, and the plan starts with no actions", async ({ page }) => {
  await openDialog(page);
  await pickPerson(page, "priya");
  await page.getByTestId("plan-target-role").fill("Senior Designer");
  await page.getByTestId("plan-range-6").click();
  await page.getByTestId("plan-more-details").click();
  await expect(page.getByTestId("plan-more-details")).toHaveAttribute("aria-expanded", "true");
  await page.locator("#plan-mentor").fill("Marcus Vance");
  await page.locator("#plan-budget").fill("1200");
  await page.locator("#plan-priority").selectOption("low");

  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/plans");
  await page.getByTestId("create-plan-submit").click();
  expect((await created).status()).toBe(201);
  const mine = await plansWhere(page, (p) => p.targetRole === "Senior Designer");
  try {
    expect(mine).toHaveLength(1);
    const plan = await (await page.request.get(`/api/plans/${mine[0].id}`)).json();
    expect(plan).toMatchObject({ targetRole: "Senior Designer", mentorName: "Marcus Vance", budgetAllocated: 1200, priority: "low" });
    expect(plan.goals).toHaveLength(0);
  } finally {
    for (const p of mine) await deletePlan(page, p.id);
  }
});

test("keyboard: Escape closes the list first, then the dialog; Tab stays inside; reopening starts empty", async ({ page }) => {
  await openDialog(page);
  const search = page.getByTestId("plan-employee-search");
  await search.fill("a");
  await expect(page.getByTestId("plan-employee-option").first()).toBeVisible();
  await search.press("Escape");
  await expect(page.getByTestId("plan-employee-option")).toHaveCount(0);
  await expect(page.getByTestId("create-plan-dialog")).toBeVisible();
  await search.press("Escape");
  await expect(page.getByTestId("create-plan-dialog")).toHaveCount(0);

  await page.getByTestId("app-topbar").getByTestId("nav-new-plan").click();
  await expect(page.getByTestId("plan-employee-search")).toHaveValue("");

  for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("[data-testid=create-plan-dialog]"))).toBe(true);
  await expect(page.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
});
