import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

async function open(page: Page, email: string) {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto("/");
  await expect(page.getByTestId("nav-plans")).toBeVisible();
}

test.describe("login screen", () => {
  test("the demo password is filled in from the server", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByTestId("login-password")).toHaveValue(PASSWORD);
  });

  test("three wrong passwords lock the account and the screen says so", async ({ page }) => {
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(USERS.jordan);
    for (let i = 0; i < 3; i++) {
      await page.getByTestId("login-password").fill("wrong-password-" + i);
      await page.locator('button[type="submit"]').click();
      await expect(page.getByTestId("login-error")).toBeVisible();
    }
    await expect(page.getByTestId("login-error")).toContainText(/locked/i);

    // the right password is refused too, and nobody is signed in
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page.getByTestId("login-error")).toContainText(/locked/i);
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("HR tools", () => {
  test("HR resets a password from the directory and the new one works", async ({ page }) => {
    await open(page, USERS.hr);
    await page.getByTestId("nav-tab-employees").click();
    const resetButtons = page.locator('[data-testid^="reset-password-"]');
    await expect(resetButtons.first()).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await page.getByTestId("reset-password-" + (await idOf(page, USERS.priya))).click();
    const temp = (await page.getByTestId("temporary-password").textContent())!.trim();
    expect(temp.length).toBeGreaterThanOrEqual(12);

    const ok = await page.request.post("/api/auth/login", { data: { email: USERS.priya, password: temp } });
    expect(ok.status()).toBe(200);
  });

  test("the new-employee form picks the manager from a list of people", async ({ page }) => {
    await open(page, USERS.hr);
    await page.getByTestId("nav-tab-employees").click();
    await page.getByTestId("add-employee").click();
    const select = page.getByTestId("new-employee-manager");
    await expect(select).toBeVisible();
    await expect(select.locator("option", { hasText: "Sarah Jenkins" })).toHaveCount(1);
  });

  test("the administration area has an activity log with the sign-ins", async ({ page }) => {
    await open(page, USERS.admin);
    await page.getByTestId("nav-tab-admin").click();
    await page.getByTestId("admin-subtab-audit").click();
    const log = page.getByTestId("audit-log");
    await expect(log).toBeVisible();
    await expect(log.getByText("login.success").first()).toBeVisible();
  });

  test("employees and managers have no reset buttons", async ({ page }) => {
    await open(page, USERS.sarah);
    await expect(page.locator('[data-testid^="reset-password-"]')).toHaveCount(0);
  });
});

async function idOf(page: Page, email: string): Promise<number> {
  const list = await page.request.get("/api/employees");
  const found = (await list.json()).find((e: { email: string }) => e.email === email);
  return found.id;
}
