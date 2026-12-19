import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { setModules } from "./modules-helper";

// Recognitions: the giver chooses the company board or a restricted audience.

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => setModules(page, { recognitions: true }));

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

test("a public recognition is on the board, a restricted one only for the people concerned", async ({ page }) => {
  const stamp = Date.now();
  const publicText = `Pubblico ${stamp}`;
  const restrictedText = `Riservato ${stamp}`;

  await signIn(page, USERS.alex);
  await page.goto("/recognitions");
  await expect(page.getByTestId("nav-recognitions")).toBeVisible();

  const give = async (text: string, visibility: "public" | "restricted") => {
    await page.getByTestId("recognition-search").fill("Priya");
    await page.locator('[data-testid^="recognition-pick-"]').first().click();
    await expect(page.getByTestId("recognition-recipient")).toContainText("Priya");
    await page.getByTestId("recognition-value").selectOption("teamwork");
    await page.getByTestId("recognition-message").fill(text);
    await page.getByTestId(`recognition-visibility-${visibility}`).check();
    await page.getByTestId("recognition-send").click();
    await expect(page.getByTestId("recognition-notice")).toBeVisible();
  };
  await give(publicText, "public");
  await give(restrictedText, "restricted");

  // the giver: the public one on the board, the restricted one only under "Given", with its badge
  await expect(page.locator("main")).toContainText(publicText);
  await expect(page.locator("main")).not.toContainText(restrictedText);
  await page.getByTestId("recognitions-tab-given").click();
  const mine = page.locator('li[data-testid^="recognition-"]').filter({ hasText: restrictedText }).first();
  await expect(mine).toBeVisible();
  await expect(mine.locator('[data-testid^="recognition-restricted-"]')).toBeVisible();

  // a colleague: the board has the public one only
  await signIn(page, USERS.david);
  await page.goto("/recognitions");
  await expect(page.locator("main")).toContainText(publicText);
  await expect(page.locator("main")).not.toContainText(restrictedText);

  // the recipient sees both, the restricted one under "Received"
  await signIn(page, USERS.priya);
  await page.goto("/recognitions");
  await page.getByTestId("recognitions-tab-received").click();
  await expect(page.locator("main")).toContainText(publicText);
  await expect(page.locator("main")).toContainText(restrictedText);

  // cleanup by the giver
  await signIn(page, USERS.alex);
  await page.goto("/recognitions");
  await page.getByTestId("recognitions-tab-given").click();
  for (const text of [publicText, restrictedText]) {
    page.once("dialog", (d) => d.accept());
    const row = page.locator('li[data-testid^="recognition-"]').filter({ hasText: text }).first();
    await row.locator('[data-testid^="recognition-delete-"]').click();
    await expect(page.locator("main")).not.toContainText(text);
  }
});
