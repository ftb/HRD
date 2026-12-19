import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { setModules } from "./modules-helper";

// 1:1 meetings: the manager writes a meeting with a private note; the person reads the shared part, HR only reads.

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => setModules(page, { oneToOne: true }));

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

test("the manager writes a meeting, the person reads the shared notes, HR only reads, the private note stays private", async ({ page }) => {
  const topic = `Incontro ${Date.now()}`;

  await signIn(page, USERS.sarah);
  await page.goto("/one-to-one");
  const people = page.locator('[data-testid^="one-to-one-person-"]');
  await expect(people.first()).toBeVisible();
  await page.getByRole("button", { name: /Alex Rivera/ }).click();
  await page.getByTestId("one-to-one-add").click();
  await page.getByTestId("one-to-one-topic").fill(topic);
  await page.getByTestId("one-to-one-notes").fill("Parlato dei carichi di lavoro");
  await page.getByTestId("one-to-one-private").fill("Riservato del manager");
  await page.getByTestId("one-to-one-save").click();
  const card = page.locator('[data-testid^="one-to-one-meeting-"]').filter({ hasText: topic });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Parlato dei carichi di lavoro");
  await expect(card).toContainText("Riservato del manager");

  // the person: shared notes yes, the manager's private note no, and the menu has the entry
  await signIn(page, USERS.alex);
  await page.goto("/one-to-one");
  await expect(page.getByTestId("nav-one-to-one")).toBeVisible();
  const mine = page.locator('[data-testid^="one-to-one-meeting-"]').filter({ hasText: topic });
  await expect(mine).toContainText("Parlato dei carichi di lavoro");
  await expect(mine).not.toContainText("Riservato del manager");
  await expect(page.getByTestId("one-to-one-add")).toBeVisible();

  // HR: reads, cannot add, sees no private note
  await signIn(page, USERS.hr);
  await page.goto("/one-to-one");
  await page.getByTestId("one-to-one-search").fill("Alex");
  await page.getByRole("button", { name: /Alex Rivera/ }).click();
  const seen = page.locator('[data-testid^="one-to-one-meeting-"]').filter({ hasText: topic });
  await expect(seen).toContainText("Parlato dei carichi di lavoro");
  await expect(seen).not.toContainText("Riservato del manager");
  await expect(page.getByTestId("one-to-one-add")).toHaveCount(0);
  await expect(page.getByTestId("one-to-one-read-only")).toBeVisible();

  // cleanup: HR deletes it
  page.once("dialog", (d) => d.accept());
  await seen.locator('[data-testid^="one-to-one-delete-"]').click();
  await expect(seen).toHaveCount(0);
});
