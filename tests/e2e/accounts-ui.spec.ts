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

  test("the new-employee form picks the manager by searching the people", async ({ page }) => {
    await open(page, USERS.hr);
    await page.getByTestId("nav-tab-employees").click();
    await page.getByTestId("add-employee").click();
    const manager = page.getByTestId("new-employee-manager");
    await expect(manager).toBeVisible();
    await manager.getByTestId("plan-employee-search").fill("Sarah");
    await expect(manager.getByTestId("plan-employee-option")).toHaveCount(1);
    await expect(manager.getByTestId("plan-employee-option")).toContainText("Sarah Jenkins");
    await manager.getByTestId("plan-employee-option").click();
    await expect(manager.getByTestId("plan-employee-selected")).toContainText("Sarah Jenkins");
  });

  test("the administration area has an activity log with the sign-ins", async ({ page }) => {
    await open(page, USERS.admin);
    await page.getByTestId("nav-tab-admin").click();
    await page.getByTestId("admin-subtab-audit").click();
    const log = page.getByTestId("audit-log");
    await expect(log).toBeVisible();
    await expect(log.getByText("login.success").first()).toBeVisible();
    // entries older than the retention period are archived to a file: the screen says so
    await expect(log.getByTestId("audit-retention")).toContainText("3");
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

test.describe("sessions", () => {
  /** A signed-in page of its own browser context, like a second device. */
  async function secondDevice(browser: import("@playwright/test").Browser, email: string, password = PASSWORD) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const login = await page.request.post("/api/auth/login", { data: { email, password } });
    expect(login.status()).toBe(200);
    await page.goto("/");
    await expect(page.getByTestId("nav-plans")).toBeVisible();
    return { ctx, page };
  }

  /** Makes the open page check its session now, as it does every 20 seconds and when the tab comes back. */
  const nudge = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  test("the profile lists where you are signed in, and ending another session signs that device out at once", async ({ page, browser }) => {
    await open(page, USERS.alex);
    const other = await secondDevice(browser, USERS.alex);

    await page.goto("/profile");
    await page.getByTestId("profile-tab-security").click();
    const panel = page.getByTestId("sessions-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("session-current")).toHaveCount(1);
    const revokeButtons = panel.locator('[data-testid^="session-revoke-"]');
    await expect(revokeButtons).toHaveCount(2);

    // end the session that is not this one
    const rows = panel.locator('[data-testid^="session-"]:not([data-testid^="session-revoke-"]):not([data-testid="session-current"])');
    const otherRow = rows.filter({ hasNot: page.getByTestId("session-current") });
    page.once("dialog", (d) => d.accept());
    await otherRow.locator('[data-testid^="session-revoke-"]').click();
    await expect(revokeButtons).toHaveCount(1);

    // the other device has not done anything yet, and is already out: its page notices and goes to the sign-in
    await nudge(other.page);
    await expect(other.page).toHaveURL(/\/login/);
    expect((await other.page.request.get("/api/plans")).status()).toBe(401);

    // this device carries on
    expect((await page.request.get("/api/plans")).status()).toBe(200);
    await other.ctx.close();
  });

  test("'sign out everywhere else' keeps only this session", async ({ page, browser }) => {
    await open(page, USERS.alex);
    const a = await secondDevice(browser, USERS.alex);
    const b = await secondDevice(browser, USERS.alex);

    await page.goto("/profile");
    await page.getByTestId("profile-tab-security").click();
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("sessions-revoke-others").click();
    await expect(page.locator('[data-testid^="session-revoke-"]')).toHaveCount(1);
    await expect(page.getByTestId("sessions-revoke-others")).toBeDisabled();

    for (const d of [a, b]) {
      await nudge(d.page);
      await expect(d.page).toHaveURL(/\/login/);
      await d.ctx.close();
    }
    expect((await page.request.get("/api/plans")).status()).toBe(200);
  });

  test("HR signs a person out everywhere from the directory", async ({ page, browser }) => {
    const email = `sessions.${Math.random().toString(36).slice(2)}@company.internal`;
    await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
    const created = await page.request.post("/api/employees", { data: { name: "Session Person", email, title: "Analyst", password: "initial-pass-123" } });
    const id = (await created.json()).id;
    // the person is created with a temporary password; choose their own first so the page is the usual one
    const person = await browser.newContext();
    const pp = await person.newPage();
    await pp.request.post("/api/auth/login", { data: { email, password: "initial-pass-123" } });
    await pp.request.patch(`/api/employees/${id}`, { data: { password: "person-own-pass-1" } });
    await pp.goto("/");
    await expect(pp.getByTestId("nav-plans")).toBeVisible();

    await page.goto("/");
    await page.getByTestId("nav-tab-employees").click();
    await page.getByTestId(`sessions-${id}`).click();
    const panel = page.getByTestId("sessions-panel");
    await expect(panel.locator('[data-testid^="session-revoke-"]')).toHaveCount(1);
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("sessions-sign-out-all").click();
    await expect(panel.locator('[data-testid^="session-revoke-"]')).toHaveCount(0);

    await nudge(pp);
    await expect(pp).toHaveURL(/\/login/);
    await person.close();
  });

  test("employees and managers have no sessions button in the directory", async ({ page }) => {
    await open(page, USERS.sarah);
    await expect(page.locator('[data-testid^="sessions-"]')).toHaveCount(0);
  });
});
