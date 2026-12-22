import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The table view of the plans: employee (photo and name), department, plans & target role, status, completion
// (the percentage only) and actions.

test.use({ viewport: { width: 1280, height: 900 } });

test("the table of the plans has six columns and shows the completion as a percentage only", async ({ page }) => {
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("plans-view-table").click();

  const table = page.getByTestId("plans-table");
  await expect(table).toBeVisible();
  await expect(table.locator("thead th")).toHaveCount(6);
  // the order: employee, department, plan & target role, status, completion, actions
  const heads = (await table.locator("thead th").allTextContents()).map((h) => h.trim());
  expect(heads[2]).toMatch(/&/); // "Development Plans & Target Role"
  expect(heads.join("|")).not.toMatch(/Budget|Period|Periodo/i);

  const row = table.locator("tbody tr").first();
  await expect(row.locator("td")).toHaveCount(6);
  await expect(row.locator("td").nth(4)).toHaveText(/^\d{1,3}%$/);
  await expect(row.locator("td").nth(4).locator("div")).toHaveCount(0); // no progress bar
  await expect(row.locator("td").nth(5).getByRole("button")).toHaveCount(1);
  await expect(row.locator("td").first().locator("img, div").first()).toBeVisible(); // photo or initial
});
