import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The bar shows the name next to the photo and the menu behind it leads to the personal profile (all roles).

const NAMES: Record<string, string> = {
  alex: "Alex Rivera",
  sarah: "Sarah Jenkins",
  hr: "Elena Rostova",
};

test.describe("name next to the photo in the header", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const key of ["alex", "sarah", "hr"] as const) {
    test(`${key}: name visible and menu opens the profile`, async ({ page }) => {
      await page.request.post("/api/auth/login", { data: { email: USERS[key], password: PASSWORD } });
      await page.goto("/");
      const name = page.getByTestId("user-menu-name");
      await expect(name).toBeVisible();
      await expect(name).toContainText(NAMES[key]);
      await page.getByTestId("user-menu-button").click();
      await page.getByRole("menuitem").first().click();
      await expect(page).toHaveURL(/\/profile$/);
    });
  }
});
