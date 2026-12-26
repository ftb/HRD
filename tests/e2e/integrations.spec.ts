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

  test("an administrator adds a Teams webhook and a signed one, sends a test, pauses and deletes them", async ({ page }) => {
    await open(page, USERS.admin);
    await page.getByTestId("admin-subtab-integrations").click();
    await expect(page.getByTestId("webhooks")).toBeVisible();

    // needs a name, an address and at least one event
    await expect(page.getByTestId("webhook-create")).toBeDisabled();
    const teamsName = `Canale Teams ${Date.now()}`;
    await page.getByTestId("webhook-name").fill(teamsName);
    await page.getByTestId("webhook-url").fill("https://prod-1.westeurope.logic.azure.com/workflows/abc?sig=e2e");
    await page.getByTestId("webhook-create").click();
    const teamsRow = page.locator('[data-testid^="webhook-row-"]', { hasText: teamsName });
    await expect(teamsRow).toBeVisible();
    await expect(teamsRow).toContainText("prod-1.westeurope.logic.azure.com");
    await expect(teamsRow).not.toContainText("sig=e2e"); // the address is not shown again
    await expect(page.getByTestId("webhook-secret")).toHaveCount(0); // a Teams webhook has no secret

    // a signed one shows its secret once
    const jsonName = `Sistema ${Date.now()}`;
    await page.getByTestId("webhook-name").fill(jsonName);
    await page.getByTestId("webhook-kind").selectOption("generic");
    await page.getByTestId("webhook-url").fill("https://hooks.example.com/hrd");
    await page.getByTestId("webhook-event-plan.checkin_late").uncheck();
    await page.getByTestId("webhook-create").click();
    expect((await page.getByTestId("webhook-secret").textContent())!.trim()).toMatch(/^whsec_/);
    const jsonRow = page.locator('[data-testid^="webhook-row-"]', { hasText: jsonName });
    await expect(jsonRow).toBeVisible();
    await expect(jsonRow).not.toContainText(/Check-in in ritardo|Check-in late/);
    await page.reload();
    await page.getByTestId("admin-subtab-integrations").click();
    await expect(page.getByTestId("webhook-secret")).toHaveCount(0);

    // the test message to an address that cannot be reached says so (nothing leaves the machine: the name does not resolve)
    await page.locator('[data-testid^="webhook-row-"]', { hasText: jsonName }).locator('[data-testid^="webhook-test-"]').click();
    await expect(page.getByTestId("webhook-test-result")).toBeVisible();

    // pause and resume
    const row = () => page.locator('[data-testid^="webhook-row-"]', { hasText: jsonName });
    await row().locator('[data-testid^="webhook-toggle-"]').click();
    await expect(row()).toContainText(/Paused|In pausa/);
    await row().locator('[data-testid^="webhook-toggle-"]').click();
    await expect(row()).not.toContainText(/Paused|In pausa/);

    // the log of deliveries opens (empty: nothing happened to a plan)
    await row().locator('[data-testid^="webhook-deliveries-"]').click();
    await expect(page.locator('[data-testid^="webhook-log-"]')).toBeVisible();

    // delete both
    for (const n of [jsonName, teamsName]) {
      page.once("dialog", (d) => void d.accept());
      await page.locator('[data-testid^="webhook-row-"]', { hasText: n }).locator('[data-testid^="webhook-delete-"]').click();
      await expect(page.locator('[data-testid^="webhook-row-"]', { hasText: n })).toHaveCount(0);
    }
  });

  test("HR Development and HR do not see the page", async ({ page }) => {
    await open(page, USERS.hr);
    await expect(page.getByTestId("admin-subtab-integrations")).toHaveCount(0);
  });
});
