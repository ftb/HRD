import { expect, test, type Page } from "@playwright/test";
import { OUTBOX, PASSWORD, USERS, tokenFromMail, waitForMails } from "../api/helpers";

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

test.describe("password recovery", () => {
  test("the sign-in page links to it, and it answers the same for any address", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("forgot-link").click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await page.getByTestId("forgot-email").fill("nobody.at.all@company.internal");
    await page.getByTestId("forgot-submit").click();
    await expect(page.getByTestId("forgot-sent")).toBeVisible();
  });

  test("a reset link without a token explains itself", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByTestId("reset-error")).toBeVisible();
  });

  test("an invalid link is refused with a message", async ({ page }) => {
    await page.goto("/reset-password?token=not-a-real-token");
    await page.getByTestId("reset-password").fill("whatever-pass-12");
    await page.getByTestId("reset-confirm").fill("whatever-pass-12");
    await page.getByTestId("reset-submit").click();
    await expect(page.getByTestId("reset-error")).toContainText(/invalid|expired/i);
  });

  test.describe("with the email delivered to the test outbox", () => {
    test.skip(!OUTBOX, "TEST_MAIL_OUTBOX is not set (it must equal MAIL_OUTBOX_DIR of the app)");

    test("emailed link sets a new password, then the person can sign in", async ({ page }) => {
      // a person created for this test, so no other spec loses its login
      const email = `recover.${Math.random().toString(36).slice(2)}@company.internal`;
      await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
      const created = await page.request.post("/api/employees", { data: { name: "Recover Person", email, title: "Analyst", password: "initial-pass-123" } });
      expect(created.status()).toBe(201);
      await page.request.post("/api/auth/logout");

      await page.goto("/forgot-password");
      await page.getByTestId("forgot-email").fill(email);
      await page.getByTestId("forgot-submit").click();
      await expect(page.getByTestId("forgot-sent")).toBeVisible();

      const [mail] = await waitForMails(email, 1);
      await page.goto(`/reset-password?token=${encodeURIComponent(tokenFromMail(mail))}`);
      await page.getByTestId("reset-password").fill("brand-new-pass-1");
      await page.getByTestId("reset-confirm").fill("brand-new-pass-2");
      await page.getByTestId("reset-submit").click();
      await expect(page.getByTestId("reset-error")).toBeVisible(); // the two do not match

      await page.getByTestId("reset-confirm").fill("brand-new-pass-1");
      await page.getByTestId("reset-submit").click();
      await expect(page.getByTestId("reset-done")).toBeVisible();

      await page.goto("/login");
      await page.locator('input[type="email"]').fill(email);
      await page.getByTestId("login-password").fill("brand-new-pass-1");
      await page.locator('button[type="submit"]').click();
      await expect(page.getByTestId("nav-plans")).toBeVisible();
    });
  });
});

test.describe("HR tools", () => {
  test("HR resets a password from the directory; the person must then choose their own", async ({ page, browser }) => {
    // a person created for this test, so no other spec loses its login
    const email = `reset.${Math.random().toString(36).slice(2)}@company.internal`;
    await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
    const created = await page.request.post("/api/employees", { data: { name: "Reset Person", email, title: "Analyst" } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).id;

    await page.goto("/");
    await expect(page.getByTestId("nav-plans")).toBeVisible();
    await page.getByTestId("nav-tab-employees").click();
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("reset-password-" + id).click();
    const temp = (await page.getByTestId("temporary-password").textContent())!.trim();
    expect(temp.length).toBeGreaterThanOrEqual(12);

    // the person signs in with the temporary password in their own browser
    const ctx = await browser.newContext();
    const user = await ctx.newPage();
    await user.goto("/login");
    await user.locator('input[type="email"]').fill(email);
    await user.getByTestId("login-password").fill(temp);
    await user.locator('button[type="submit"]').click();
    await expect(user).toHaveURL(/\/change-password/);

    // wandering off does not help: every page sends them back
    await user.goto("/");
    await expect(user).toHaveURL(/\/change-password/);

    await user.getByTestId("change-password").fill("short");
    await user.getByTestId("change-confirm").fill("short");
    await user.getByTestId("change-submit").click();
    await expect(user.getByTestId("change-error")).toBeVisible();

    await user.getByTestId("change-password").fill("a-proper-password-1");
    await user.getByTestId("change-confirm").fill("different-password-1");
    await user.getByTestId("change-submit").click();
    await expect(user.getByTestId("change-error")).toBeVisible();

    await user.getByTestId("change-password").fill(temp);
    await user.getByTestId("change-confirm").fill(temp);
    await user.getByTestId("change-submit").click();
    await expect(user.getByTestId("change-error")).toContainText(/different/i);

    await user.getByTestId("change-password").fill("a-proper-password-1");
    await user.getByTestId("change-confirm").fill("a-proper-password-1");
    await user.getByTestId("change-submit").click();
    await expect(user).toHaveURL(/localhost:\d+\/$|\/$/);
    await expect(user.getByTestId("nav-plans")).toBeVisible();

    // and the plans page is no longer bounced to the change screen
    await user.goto("/");
    await expect(user.getByTestId("nav-plans")).toBeVisible();
    await ctx.close();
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
