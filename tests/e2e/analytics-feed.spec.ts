import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// HR analytics page: the department overview, the skill gaps and the check-in feed are translated, and the rating of a
// check-in stays inside its card (also in a narrow window, where three cards share the width).

const signIn = (page: import("@playwright/test").Page, email: string) =>
  page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

for (const width of [1280, 820]) {
  test(`the three sections are in the interface language and the ratings stay in their cards (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, USERS.hr);
    await page.goto("/?tab=analytics");

    await expect(page.getByText("Panoramica dello sviluppo per dipartimento")).toBeVisible();
    await expect(page.getByText("Principali gap di competenze")).toBeVisible();
    await expect(page.getByText("Feedback recenti dei check-in")).toBeVisible();
    for (const english of ["Department Development Overview", "Key Skill Gaps", "Recent Check-in Feedback Stream", "Reviewer:"]) {
      await expect(page.getByText(english, { exact: true })).toHaveCount(0);
    }

    const ratings = page.getByTestId("feed-rating");
    expect(await ratings.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await ratings.count()); i++) {
      const badge = ratings.nth(i);
      await expect(badge).not.toHaveText(/Expectations|On Track|Needs Attention|Blocked/);
      const card = badge.locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
      const [b, c] = [await badge.boundingBox(), await card.boundingBox()];
      expect(b && c).toBeTruthy();
      expect(b!.x).toBeGreaterThanOrEqual(c!.x);
      expect(b!.x + b!.width).toBeLessThanOrEqual(c!.x + c!.width + 0.5);
    }
  });
}
