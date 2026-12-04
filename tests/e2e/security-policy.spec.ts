import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The Content-Security-Policy is only worth having if the app still works under it and if it really stops
// script that did not come from the app. Both are checked in a real browser.

test.describe("content security policy", () => {
  test("the app loads, signs in and navigates without a single policy violation", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => /content security policy|refused to/i.test(m.text()) && violations.push(m.text()));
    page.on("pageerror", (e) => violations.push(`pageerror: ${e.message}`));

    await page.goto("/login");
    await page.locator('input[type="email"]').fill(USERS.admin);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page.getByTestId("nav-plans")).toBeVisible();
    await page.getByTestId("nav-tab-competencies").click();
    await page.goto("/profile");
    await expect(page.getByTestId("profile-tab-security")).toBeVisible();
    expect(violations).toEqual([]);
  });

  test("an inline script or handler that is not part of the app is blocked", async ({ page }) => {
    await page.goto("/login");
    const outcome = await page.evaluate(
      () =>
        new Promise<{ directive: string; ran: boolean }>((resolve) => {
          document.addEventListener("securitypolicyviolation", (e) => resolve({ directive: e.violatedDirective, ran: false }));
          // What markup injected into a page would look like: an inline event handler.
          const el = document.createElement("button");
          el.setAttribute("onclick", "window.__injected = true");
          document.body.appendChild(el);
          el.click();
          setTimeout(() => resolve({ directive: "none", ran: (window as any).__injected === true }), 800);
        })
    );
    expect(outcome.ran).toBe(false);
    expect(outcome.directive).toMatch(/^script-src/);
  });

  test("the page cannot be put in a frame on another site", async ({ page }) => {
    const res = await page.goto("/login");
    expect(res!.headers()["x-frame-options"]).toBe("DENY");
    expect(res!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  });
});
