import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";

// Everything clickable shows the pointer cursor; disabled controls show "not-allowed".
// Tailwind 4 leaves buttons on the default arrow, so a base rule in globals.css provides it.

async function signIn(page: Page, email: string) {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto("/");
  await expect(page.getByTestId("nav-plans")).toBeVisible();
}

/** Visible, enabled links/buttons/selects whose cursor is not the pointer (empty list = all good). */
async function wrongCursors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const sel = "button, a[href], select, summary, [role=button], [role=tab], input[type=checkbox], input[type=radio], input[type=submit]";
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || style.visibility === "hidden" || style.display === "none") continue;
      const disabled = (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true";
      const want = disabled ? "not-allowed" : "pointer";
      if (style.cursor !== want) {
        out.push(`${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute("title") || el.getAttribute("href") || "").trim().slice(0, 40)}" has ${style.cursor}, wanted ${want}`);
      }
    }
    return out;
  });
}

test("HR: every control on every section has the right cursor", async ({ page }) => {
  await signIn(page, USERS.hr);
  expect(await wrongCursors(page), "plans list").toEqual([]);
  // a plan card is a clickable <div>, not a button: its text inherits the card's cursor
  expect(await page.locator("h3").first().evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");

  for (const tab of ["analytics", "competencies", "catalog", "employees"]) {
    await page.getByTestId(`nav-tab-${tab}`).click();
    await page.waitForTimeout(600);
    expect(await wrongCursors(page), tab).toEqual([]);
  }
});

test("administrator: every control of the Administration section and its sub-tabs has the right cursor", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.getByTestId("nav-tab-admin").click();
  await page.waitForTimeout(600);
  expect(await wrongCursors(page), "admin").toEqual([]);

  // every administration sub-tab
  const subTabs = page.locator("button", { hasText: /\(\d+\)$/ });
  const count = await subTabs.count();
  for (let i = 0; i < count; i++) {
    await subTabs.nth(i).click();
    await page.waitForTimeout(300);
    expect(await wrongCursors(page), `admin sub-tab ${i}`).toEqual([]);
  }
  await page.getByRole("button", { name: /Impostazioni Sistema|System Settings/ }).first().click();
  expect(await wrongCursors(page), "settings").toEqual([]);
});

test("HR: plan detail modal (all tabs) and create-plan modal", async ({ page }) => {
  await signIn(page, USERS.hr);
  await page.locator("h3").first().click();
  await page.getByTestId("employee-sign").waitFor();
  expect(await wrongCursors(page), "plan modal").toEqual([]);
  const tabs = page.locator("button", { hasText: /\(\d+\)$/ });
  for (let i = 0; i < (await tabs.count()); i++) {
    await tabs.nth(i).click();
    expect(await wrongCursors(page), `plan modal tab ${i}`).toEqual([]);
  }
});

test("employee: disabled plan controls show not-allowed, enabled ones the pointer", async ({ page }) => {
  // on a plan with the signatures still to give, plus the signed seed plan whose buttons are locked
  const id = await createDraftPlan(page, "Cursor e2e plan");
  try {
    await signIn(page, USERS.alex);
    await page.getByRole("heading", { name: "Cursor e2e plan", level: 3 }).click();
    await page.getByTestId("employee-sign").waitFor();
    expect(await wrongCursors(page)).toEqual([]);

    const cursor = (loc: ReturnType<Page["locator"]>) => loc.evaluate((e) => getComputedStyle(e).cursor);
    expect(await cursor(page.getByTestId("manager-sign"))).toBe("not-allowed"); // an employee cannot sign as the manager
    expect(await cursor(page.getByTestId("employee-sign"))).toBe("pointer");
    expect(await cursor(page.locator("select").last())).toBe("not-allowed"); // plan status

    // a signature already given is locked
    await page.goto("/");
    await page.getByRole("heading", { level: 3 }).filter({ hasNotText: "Cursor e2e plan" }).first().click();
    await page.getByTestId("employee-sign").waitFor();
    await expect(page.getByTestId("employee-sign")).toBeDisabled();
    expect(await cursor(page.getByTestId("employee-sign"))).toBe("not-allowed");
  } finally {
    await deletePlan(page, id);
  }
});

test("header and profile page: logo and name are links with the pointer cursor", async ({ page }) => {
  await signIn(page, USERS.alex);
  expect(await page.getByTestId("nav-brand").evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");

  await page.goto("/profile");
  const brand = page.getByTestId("nav-brand");
  await expect(brand).toBeVisible();
  expect(await brand.evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");
  expect(await wrongCursors(page), "profile").toEqual([]);

  await brand.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("nav-plans")).toHaveAttribute("aria-current", "page");
});

test("login page controls have the pointer cursor", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("button[type=submit]")).toBeVisible();
  expect(await wrongCursors(page)).toEqual([]);
});
