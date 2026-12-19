import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { SSO_ENABLED } from "../api/mock-idp";

// Administration → "Accesso e sincronizzazione": how people sign in and whether the provider provisions accounts.
// In the default configuration (passwords only, SCIM off).

test.use({ viewport: { width: 1280, height: 900 } });
test.skip(SSO_ENABLED, "the default configuration is checked here; with TEST_SSO=1 the API tests cover SCIM on");

type PageT = import("@playwright/test").Page;
const signIn = (page: PageT, email: string) => page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

test("the administrator sees passwords only, SCIM off, and the counts of the people", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/?tab=admin");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-subtab-sso").click();

  await expect(page.getByTestId("sso-status")).toBeVisible();
  await expect(page.getByTestId("sso-mode")).toContainText("password");
  await expect(page.getByTestId("sso-scim-health")).toHaveAttribute("data-health", "off");
  // SCIM off: no activity and no events, and nothing to flag
  await expect(page.getByTestId("sso-activity")).toHaveCount(0);
  await expect(page.getByTestId("sso-recent")).toHaveCount(0);
  await expect(page.getByTestId("sso-warnings")).toBeVisible();
  await expect(page.locator('[data-testid^="sso-warning-"]')).toHaveCount(0);

  const status = await (await page.request.get("/api/admin/sso-status")).json();
  await expect(page.getByTestId("sso-people-unlinked")).toContainText(String(status.people.unlinked));

  // the refresh button reloads without leaving the tab
  await page.getByTestId("sso-refresh").click();
  await expect(page.getByTestId("sso-status")).toBeVisible();
});
