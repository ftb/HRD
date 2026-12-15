import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The bell: a new plan shows up as an unread notification; opening it opens the plan; the email preference and
// the administration thresholds can be changed.

test.use({ viewport: { width: 1280, height: 800 } });

const signIn = (page: import("@playwright/test").Page, email: string) =>
  page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

test("a new plan reaches the person's bell; opening the notification opens the plan", async ({ page }) => {
  // HR creates a plan for Alex
  await signIn(page, USERS.hr);
  const people = await (await page.request.get("/api/employees")).json();
  const alexId = people.find((e: { email: string }) => e.email === USERS.alex).id;
  const title = `Piano campanella ${Date.now()}`;
  const created = await page.request.post("/api/plans", {
    data: { employeeId: alexId, title, targetRole: "Tech Lead", startDate: "2026-01-01", targetCompletionDate: "2027-12-31" },
  });
  expect(created.status()).toBe(201);
  const planId = (await created.json()).id;

  // Alex sees it
  await signIn(page, USERS.alex);
  await page.goto("/profile"); // not the home page: the link has to take the person there
  const bell = page.locator('[data-testid="notification-bell"]:visible');
  await expect(page.locator('[data-testid="notification-count"]:visible')).toBeVisible();
  await bell.click();
  const panel = page.getByTestId("notification-panel");
  const item = panel.locator(`[data-read="false"]`).filter({ hasText: title });
  await expect(item).toBeVisible();

  await item.click();
  await expect(page).toHaveURL(new RegExp(`/\\?plan=${planId}`));
  await expect(page.getByTestId("plan-detail-title")).toContainText(title);

  // read now: it stays in the list, no longer unread
  await expect
    .poll(async () => (await (await page.request.get("/api/notifications")).json()).items.find((n: { planId: number; read: boolean }) => n.planId === planId)?.read)
    .toBe(true);
});

test("mark all as read empties the count", async ({ page }) => {
  await signIn(page, USERS.hr);
  const people = await (await page.request.get("/api/employees")).json();
  const alexId = people.find((e: { email: string }) => e.email === USERS.alex).id;
  await page.request.post("/api/plans", {
    data: { employeeId: alexId, title: `Piano da leggere ${Date.now()}`, targetRole: "Tech Lead", startDate: "2026-01-01", targetCompletionDate: "2027-12-31" },
  });
  await signIn(page, USERS.alex);
  await page.goto("/");
  await expect(page.locator('[data-testid="notification-count"]:visible')).toBeVisible();
  await page.locator('[data-testid="notification-bell"]:visible').click();
  await page.getByTestId("notification-mark-all").click();
  await expect(page.locator('[data-testid="notification-count"]:visible')).toHaveCount(0);
});

test("the email copy can be switched off in the profile", async ({ page }) => {
  await signIn(page, USERS.alex);
  await page.goto("/profile");
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  const toggle = page.getByTestId("notify-email-toggle");
  await expect(toggle).toBeChecked();
  await toggle.click(); // saved by the server, then the box changes
  await expect(toggle).not.toBeChecked();
  await page.reload();
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  await expect(page.getByTestId("notify-email-toggle")).not.toBeChecked();
  await page.getByTestId("notify-email-toggle").click();
  await expect(page.getByTestId("notify-email-toggle")).toBeChecked();
});

test("the administration changes the reminder thresholds", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/?tab=admin");
  // the form is filled from the stored settings when the page has loaded them: typing earlier would be overwritten
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-subtab-settings").click();
  await page.getByTestId("admin-due-soon-days").fill("21");
  await page.getByTestId("admin-checkin-days").fill("40");
  await page.getByTestId("admin-settings-save").click();
  await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).settingsMap.notify_due_soon_days).toBe("21");
  // back to the defaults
  await page.getByTestId("admin-due-soon-days").fill("14");
  await page.getByTestId("admin-checkin-days").fill("30");
  await page.getByTestId("admin-settings-save").click();
  await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).settingsMap.notify_checkin_days).toBe("30");
});
