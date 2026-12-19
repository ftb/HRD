import http from "node:http";
import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { setModules } from "./modules-helper";

// AI summaries: off until an administrator switches them on. With TEST_AI=1 the app must be started with
// AI_PROVIDER=openai_compatible, AI_OPENAI_URL=http://127.0.0.1:4199/v1/chat/completions, AI_OPENAI_API_KEY=test-key
// and AI_OPENAI_MODEL=mock; a mock provider in this file answers it.

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => setModules(page, { oneToOne: true, recognitions: true }));
const LIVE = process.env.TEST_AI === "1";

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};
const setSwitch = async (page: Page, on: boolean) => {
  await signIn(page, USERS.admin);
  const res = await page.request.patch("/api/admin/settings", { data: { key: "ai_enabled", value: String(on) } });
  expect(res.status()).toBeLessThan(300);
};

test("the switch is the administrator's; while it is off nobody sees a summary button", async ({ page }) => {
  await setSwitch(page, false);
  try {
    // an administrator sees and can change it; HR sees it disabled
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "GET"),
      page.getByTestId("nav-tab-admin").click(),
    ]);
    await page.getByRole("button", { name: /Impostazioni Sistema|System Settings/ }).first().click();
    await expect(page.getByTestId("admin-ai-enabled")).toBeEnabled();
    await expect(page.getByTestId("admin-ai-enabled")).not.toBeChecked();
    await expect(page.getByTestId("admin-ai-status")).toBeVisible();

    await signIn(page, USERS.hr);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/admin/settings") && r.request().method() === "GET"),
      page.getByTestId("nav-tab-admin").click(),
    ]);
    await page.getByRole("button", { name: /Impostazioni Sistema|System Settings/ }).first().click();
    await expect(page.getByTestId("admin-ai-enabled")).toBeDisabled();

    // a person opening a plan sees no button
    await signIn(page, USERS.alex);
    await page.goto("/");
    await page.locator('h3').first().click();
    await expect(page.getByTestId("plan-detail-title")).toBeVisible();
    await expect(page.locator('[data-testid^="ai-summary-"]')).toHaveCount(0);
  } finally {
    await setSwitch(page, false);
  }
});

test.describe("with a provider", () => {
  test.skip(!LIVE, "needs the app started with the mock provider (TEST_AI=1)");

  test("the person gets a summary of a plan and of a 1:1 meeting", async ({ page }) => {
    const asked: string[] = [];
    const server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        asked.push(raw);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: "Sintesi di prova dell'IA" } }] }));
      });
    });
    await new Promise<void>((ok) => server.listen(4199, "127.0.0.1", ok));
    await setSwitch(page, true);
    try {
      await signIn(page, USERS.sarah);
      const alexId = (await (await page.request.get("/api/one-to-one/people")).json()).find((p: { name: string }) => /Alex/.test(p.name)).id;
      const meeting = await page.request.post("/api/one-to-one", { data: { employeeId: alexId, heldOn: "2026-05-05", topic: `Sintesi ${Date.now()}`, notes: "Nota condivisa", privateNote: "SEGRETO-E2E" } });
      expect(meeting.status()).toBe(201);
      const meetingId = (await meeting.json()).id;

      await signIn(page, USERS.alex);
      await page.goto("/");
      await page.locator("h3").first().click();
      await expect(page.getByTestId("plan-detail-title")).toBeVisible();
      await page.locator('[data-testid^="ai-summary-button-plan-"]').click();
      await expect(page.getByTestId("ai-summary-text")).toContainText("Sintesi di prova dell'IA");
      await expect(page.getByTestId("ai-summary-text")).toContainText(/IA|AI/);

      await page.goto("/one-to-one");
      await page.getByTestId(`ai-summary-button-meeting-${meetingId}`).click();
      await expect(page.getByTestId("ai-summary-text")).toContainText("Sintesi di prova dell'IA");
      expect(asked.join("")).toContain("Nota condivisa");
      expect(asked.join("")).not.toContain("SEGRETO-E2E");

      await signIn(page, USERS.sarah);
      await page.request.delete(`/api/one-to-one/${meetingId}`);
    } finally {
      await setSwitch(page, false);
      await new Promise((ok) => server.close(ok));
    }
  });
});
