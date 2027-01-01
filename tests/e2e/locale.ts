import type { Page } from "@playwright/test";

/**
 * The portal shows the language the person chose, and the seeded people chose Italian. Tests that read the English
 * texts pick English before the first page loads: the language is changed in the answers about the signed-in person,
 * so nothing is written to the database.
 */
export async function useEnglishUi(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("talentforge_locale", "en");
    } catch {
      /* storage not available on this page */
    }
  });
  await page.route(/\/api\/auth\/(me|login)$/, async (route) => {
    const response = await route.fetch();
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      await route.fulfill({ response });
      return;
    }
    const data = body as { user?: { preferredLanguage?: string } };
    if (data.user) data.user.preferredLanguage = "en";
    await route.fulfill({ response, json: data });
  });
}
