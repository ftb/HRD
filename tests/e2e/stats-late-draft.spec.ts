import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Statistics page: plans in draft and plans behind schedule.

test("the statistics page shows the draft count and the plans behind schedule", async ({ page }) => {
  const login = await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  expect(login.ok()).toBeTruthy();

  // Same numbers as the API, whatever the data is.
  const api = await (await page.request.get("/api/analytics")).json();

  await page.goto("/?tab=analytics");
  await expect(page.getByTestId("stat-draft-plans")).toBeVisible();
  await expect(page.getByTestId("stat-draft-count")).toHaveText(String(api.draftPlans));
  await expect(page.getByTestId("stat-overdue-count")).toHaveText(String(api.overduePlans));

  if (api.overduePlans > 0) {
    const items = page.getByTestId("stat-overdue-list").locator("li");
    await expect(items).toHaveCount(api.overduePlanList.length);
    await expect(items.first()).toContainText(api.overduePlanList[0].employeeName);
    await expect(items.first()).toContainText(/\d+/); // days late
  } else {
    await expect(page.getByTestId("stat-overdue-list")).toHaveCount(0);
  }

  // Both cards fit the width of a phone.
  await page.setViewportSize({ width: 375, height: 800 });
  for (const id of ["stat-draft-plans", "stat-overdue-plans"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  }
});
