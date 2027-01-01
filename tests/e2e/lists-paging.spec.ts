import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

// Long lists come a page at a time from the server: the plans of the home page (24 at a time), the people of the
// directory (30), and the plans offered when a course is added to one (20); search and filters are asked of the server.

test.use({ viewport: { width: 1280, height: 900 } });

const MANY = 26; // one page of plans is 24

async function signInAsHr(page: Page) {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } })).ok()).toBeTruthy();
}

/** `MANY` draft plans for Alex, titled `${tag} 1`..., removed by the caller with `removePlans`. */
async function makePlans(page: Page, tag: string): Promise<number[]> {
  const employees = (await (await page.request.get("/api/employees?search=alex.rivera")).json()) as { id: number }[];
  const ids: number[] = [];
  for (let i = 1; i <= MANY; i++) {
    const res = await page.request.post("/api/plans", {
      data: { employeeId: employees[0].id, title: `${tag} ${String(i).padStart(2, "0")}`, targetRole: "Lead", targetCompletionDate: "2031-06-30" },
    });
    expect(res.status()).toBe(201);
    ids.push((await res.json()).id);
  }
  return ids;
}

async function removePlans(page: Page, ids: number[]) {
  for (const id of ids) await page.request.delete(`/api/plans/${id}`);
}

test("the plans page shows 24 plans and adds the next ones on request", async ({ page }) => {
  await signInAsHr(page);
  const tag = `Paging ${Date.now()}`;
  const ids = await makePlans(page, tag);
  try {
    await page.goto("/");
    await page.getByTestId("plans-search").fill(tag);
    await expect(page.getByTestId("plans-shown")).toContainText(`24`);
    await expect(page.getByTestId("plans-shown")).toContainText(String(MANY));
    await expect(page.getByRole("heading", { name: new RegExp(`^${tag}`), level: 3 })).toHaveCount(24);

    await page.getByTestId("plans-load-more").click();
    await expect(page.getByRole("heading", { name: new RegExp(`^${tag}`), level: 3 })).toHaveCount(MANY);
    await expect(page.getByTestId("plans-load-more")).toHaveCount(0);
    await expect(page.getByTestId("plans-shown")).toContainText(`${MANY}`);

    // a narrower search starts again from the first page
    await page.getByTestId("plans-search").fill(`${tag} 07`);
    await expect(page.getByRole("heading", { name: new RegExp(`^${tag} 07`), level: 3 })).toHaveCount(1);
    await expect(page.getByRole("heading", { name: new RegExp(`^${tag}`), level: 3 })).toHaveCount(1);
    await expect(page.getByTestId("plans-load-more")).toHaveCount(0);
  } finally {
    await removePlans(page, ids);
  }
});

test("the figures at the top are the totals of all the matching plans, not of the page on screen", async ({ page }) => {
  await signInAsHr(page);
  const tag = `Totals ${Date.now()}`;
  const ids = await makePlans(page, tag);
  try {
    const summary = await (await page.request.get(`/api/plans/summary?search=${encodeURIComponent(tag)}`)).json();
    expect(summary.total).toBe(MANY);
    expect(summary.active).toBe(0); // drafts are not "active"
    await page.goto("/");
    const all = await (await page.request.get("/api/plans/summary")).json();
    // the count in the navigation is everything the person may see
    await expect(page.getByTestId("app-sidebar").getByTestId("nav-plans")).toContainText(String(all.total));
  } finally {
    await removePlans(page, ids);
  }
});

test("the directory searches, filters and pages on the server", async ({ page }) => {
  await signInAsHr(page);
  await page.goto("/?tab=employees");
  await expect(page.getByTestId("directory-shown")).toBeVisible();
  const all = Number((await page.request.get("/api/employees?limit=1")).headers()["x-total-count"]);
  await expect(page.getByTestId("directory-shown")).toContainText(String(all));

  await page.getByTestId("directory-search").fill("rivera");
  await expect(page.getByTestId("directory-shown")).toContainText("1");
  await page.getByTestId("directory-search").fill("zzzz-nobody");
  await expect(page.getByText(/no employees match/i)).toBeVisible();
  await page.getByTestId("directory-search").fill("");
  await expect(page.getByTestId("directory-shown")).toContainText(String(all));
});

test("adding a course to a plan: the plans are searched on the server, 20 at a time", async ({ page }) => {
  await signInAsHr(page);
  const tag = `Assign ${Date.now()}`;
  const ids = await makePlans(page, tag);
  try {
    await page.goto("/?tab=catalog");
    await page.getByTestId("course-assign").first().click();
    const search = page.getByTestId("assign-plan-search");
    const select = page.getByTestId("assign-plan-select");
    await expect(select.locator("option")).not.toHaveCount(0);
    expect(await select.locator("option").count()).toBeLessThanOrEqual(21);

    await search.fill(`${tag} 13`);
    await expect(select.locator("option", { hasText: `${tag} 13` })).toHaveCount(1);
    await select.selectOption({ label: await select.locator("option", { hasText: `${tag} 13` }).innerText() });
    // searching for something else does not lose the plan that was chosen
    await search.fill("zzzz-nessuno");
    await expect(select.locator("option", { hasText: `${tag} 13` })).toHaveCount(1);
  } finally {
    await removePlans(page, ids);
  }
});
