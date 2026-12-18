import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The tabs of the profile page must never hide behind a scroll bar: all of them are visible, wrapping onto
// a second row when the screen is narrow.

for (const [name, width] of [["desktop", 1280], ["tablet", 768], ["phone", 360]] as const) {
  test(`profile tabs fully visible (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.request.post("/api/auth/login", { data: { email: USERS.alex, password: PASSWORD } });
    await page.goto("/profile");
    const bar = page.getByTestId("profile-tabs");
    await expect(bar).toBeVisible();
    // measure only once the page has settled: a web font or a late request that arrives afterwards moves the tabs
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    // no horizontal scrolling inside the bar and every tab inside its box
    const overflow = await bar.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await bar.boundingBox();
    const buttons = bar.getByRole("button");
    expect(await buttons.count()).toBe(4);
    for (let i = 0; i < 4; i++) {
      const b = await buttons.nth(i).boundingBox();
      expect(b!.x).toBeGreaterThanOrEqual(box!.x - 1);
      expect(b!.x + b!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
    }
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  });
}
