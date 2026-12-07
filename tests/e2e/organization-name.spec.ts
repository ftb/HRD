import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The company name set in Administration > System Settings must show up in the header,
// on the login screen and on the profile page.
test("changing the organization name in Administration updates the portal", async ({ page, browser }) => {
  const name = `Acme Test ${Date.now()}`;
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  await page.goto("/");
  // The app also reads the settings when the page opens; let that request end first, so the wait below is for the one
  // the Administration view sends and not for this one.
  await page.waitForLoadState("networkidle");

  // The Administration view loads its tables (including the stored name) when it opens and then fills the form: typing
  // before that answer arrives would be overwritten. The field starts with the default name, so "value == original" is
  // not proof that the load is over; wait for the answer itself.
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "GET"),
    page.getByRole("button", { name: /Amministrazione|Administration|Administración/ }).first().click(),
  ]);
  await page.getByRole("button", { name: /Impostazioni Sistema|System Settings|Systemeinstellungen|Paramètres Système|Configuración del Sistema/ }).first().click();

  // wait until the form has loaded the stored value, or the late load would overwrite what we type
  const original = (await (await page.request.get("/api/admin/settings")).json()).settingsMap.organization_name;
  const input = page.locator("form input[type=text]").first();
  await expect(input).toHaveValue(original);
  try {
    await input.fill(name);
    await page.locator("form button[type=submit]").click();

    // header updates without a reload (first run after a cold start can be slow)
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 15_000 });

    // a signed-out visitor sees it on the login screen
    const anon = await browser.newContext();
    const loginPage = await anon.newPage();
    await loginPage.goto("/login");
    await expect(loginPage.getByText(name).first()).toBeVisible();
    await anon.close();

    // and it survives a reload
    await page.reload();
    await expect(page.getByText(name).first()).toBeVisible();
  } finally {
    await page.request.patch("/api/admin/settings", { data: { key: "organization_name", value: original } });
  }
});
