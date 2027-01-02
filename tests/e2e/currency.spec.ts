import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { useEnglishUi } from "./locale";

// The currency chosen in Administration > System Settings is the one of the amounts on the plan cards and of the field labels.
test("changing the currency in Administration changes how costs and budgets are shown", async ({ page }) => {
  await useEnglishUi(page);
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  const original = (await (await page.request.get("/api/admin/settings")).json()).settingsMap.currency;
  try {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByTestId("nav-tab-admin").click();
    await page.getByTestId("admin-subtab-settings").click();

    const select = page.getByTestId("admin-currency");
    await expect(select).toHaveValue("USD");
    await select.selectOption("EUR");
    await page.locator("form button[type=submit]").click();
    await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).settingsMap.currency).toBe("EUR");

    // The amounts of the departments and the labels of the forms use the euro now, with no reload.
    await page.getByTestId("admin-subtab-departments").click();
    await expect(page.locator("td", { hasText: "€" }).first()).toBeVisible();
    await expect(page.locator("td", { hasText: "$" })).toHaveCount(0);
    await page.getByRole("button", { name: "New Department" }).first().click();
    await expect(page.getByText("Annual Budget (€)")).toBeVisible();

    // and it survives a reload
    await page.reload();
    await page.getByTestId("nav-plans").click();
    await expect(page.getByTestId("plan-card-end").first()).toBeVisible();
    await expect(page.getByText("€").first()).toBeVisible();
    await expect(page.getByText("$")).toHaveCount(0);
  } finally {
    await page.request.patch("/api/admin/settings", { data: { key: "currency", value: original } });
  }
});
