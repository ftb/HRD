import { expect, test } from "@playwright/test";
import { USERS } from "../api/helpers";
import { SSO_ENABLED, SSO_ONLY } from "../api/mock-idp";

// The sign-in screen with single sign-on, against the stand-in identity provider (TEST_SSO=1, see tests/README.md).
test.describe("single sign-on screen", () => {
  test.skip(!SSO_ENABLED, "needs TEST_SSO=1 and the app started for single sign-on");

  test("offers Microsoft sign-in; in sso mode the password form waits behind the local administrator link", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByTestId("sso-login")).toBeVisible();
    if (SSO_ONLY) {
      await expect(page.getByTestId("login-password")).toHaveCount(0);
      await page.getByTestId("sso-local-admin").click();
      await expect(page.getByTestId("login-password")).toBeVisible();
    } else {
      await expect(page.getByTestId("login-password")).toBeVisible();
    }
  });

  test("the whole round trip signs the person in and lands on the portal", async ({ page }) => {
    await page.goto(`/api/auth/sso/login?login_hint=${encodeURIComponent(USERS.priya)}`);
    await expect(page.getByTestId("nav-plans")).toBeVisible();
    const me = await page.request.get("/api/auth/me");
    expect((await me.json()).user.email).toBe(USERS.priya);
  });

  test("a person with no account comes back to the sign-in screen with a message", async ({ page }) => {
    await page.goto(`/api/auth/sso/login?login_hint=${encodeURIComponent("stranger@company.internal")}`);
    await expect(page).toHaveURL(/\/login\?sso_error=no_account/);
    await expect(page.getByTestId("login-error")).toBeVisible();
    expect((await page.request.get("/api/auth/me")).status()).toBe(401);
  });
});
