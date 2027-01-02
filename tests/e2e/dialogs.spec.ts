import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// A dialog is announced as one, is named by its heading, takes the keyboard focus, keeps Tab inside, closes with
// Escape and gives the focus back to the button that opened it.

const DIALOGS = [
  { name: "new person (directory)", tab: "employees", opener: "add-employee" },
  { name: "new course (catalog)", tab: "catalog", opener: "add-course" },
] as const;

async function openTab(page: Page, tab: string) {
  await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  await page.goto(`/?tab=${tab}`);
  await page.waitForLoadState("networkidle");
}

for (const { name, tab, opener } of DIALOGS) {
  test(`${name}: dialog role and name, focus inside, Tab stays, Escape closes and returns the focus`, async ({ page }) => {
    await openTab(page, tab);
    const button = page.getByTestId(opener);
    await button.focus();
    await button.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const labelledBy = await dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    await expect(page.locator(`#${labelledBy}`)).not.toBeEmpty();
    await expect(dialog).toHaveAccessibleName(/\S/);

    // the focus moved into the dialog, and Tab never leaves it
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
  });
}

test("the close button of a dialog has a name", async ({ page }) => {
  await openTab(page, "employees");
  await page.getByTestId("add-employee").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const unnamed = await dialog.evaluate((el) =>
    Array.from(el.querySelectorAll("button")).filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label") && !b.getAttribute("title")).length
  );
  expect(unnamed).toBe(0);
});
