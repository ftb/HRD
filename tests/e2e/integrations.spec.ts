import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

async function open(page: Page, email: string) {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto("/?tab=admin");
}

test.describe("Administration > Integrations (API keys)", () => {
  test("an administrator creates a key, sees it once, uses it, and revokes it", async ({ page, request }) => {
    await open(page, USERS.admin);
    await page.getByTestId("admin-subtab-integrations").click();
    await expect(page.getByTestId("api-keys")).toBeVisible();

    // nothing can be created without a name and a scope
    await expect(page.getByTestId("api-key-create")).toBeDisabled();
    const name = `Cruscotto ${Date.now()}`;
    await page.getByTestId("api-key-name").fill(name);
    await expect(page.getByTestId("api-key-create")).toBeDisabled();
    await page.getByTestId("api-key-scope-employees:read").check();
    await page.getByTestId("api-key-create").click();

    const secret = (await page.getByTestId("api-key-secret").textContent())!.trim();
    expect(secret).toMatch(/^hrd_/);
    const row = page.locator('[data-testid^="api-key-row-"]', { hasText: name });
    await expect(row).toBeVisible();
    await expect(row).toContainText(secret.slice(0, 12));
    await expect(row).not.toContainText(secret);

    // the key works from outside the browser session
    const ok = await request.get("/api/v1/me", { headers: { authorization: `Bearer ${secret}`, "x-forwarded-for": "10.77.1.1" } });
    expect(ok.status()).toBe(200);

    // after a reload the secret is gone for good
    await page.reload();
    await page.getByTestId("admin-subtab-integrations").click();
    await expect(page.getByTestId("api-key-secret")).toHaveCount(0);

    page.once("dialog", (d) => void d.accept());
    await page.locator('[data-testid^="api-key-row-"]', { hasText: name }).locator('[data-testid^="api-key-revoke-"]').click();
    await expect(page.locator('[data-testid^="api-key-row-"]', { hasText: name })).toContainText(/revoked|revocata/i);
    const gone = await request.get("/api/v1/me", { headers: { authorization: `Bearer ${secret}`, "x-forwarded-for": "10.77.1.2" } });
    expect(gone.status()).toBe(401);
  });

  test("HR Development and HR do not see the page", async ({ page }) => {
    await open(page, USERS.hr);
    await expect(page.getByTestId("admin-subtab-integrations")).toHaveCount(0);
  });
});
