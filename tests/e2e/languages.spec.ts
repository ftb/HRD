import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";

// The administrator chooses the selectable languages; the sign-in page and the profile follow.

const setLanguages = (page: import("@playwright/test").Page, enabled: string, def = "it") =>
  page.request.patch("/api/admin/settings", {
    data: { updates: [{ key: "default_language", value: def }, { key: "enabled_languages", value: enabled }] },
  });

test.afterEach(async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  await setLanguages(page, "it,en,es,fr,de");
});

test("the administration page chooses the selectable languages, and the sign-in page offers only those", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  const defaultLang = (await (await page.request.get("/api/admin/settings")).json()).defaultLanguage as string;
  await page.goto("/?tab=admin");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-subtab-settings").click();
  await expect(page.getByTestId("admin-language-cards")).toBeVisible();

  // the texts of the settings page are translated too (the footer used to stay in English)
  const adminLang = (await (await page.request.get("/api/auth/me")).json()).preferredLanguage ?? defaultLang;
  const footer = page.getByTestId("admin-settings-effect-note");
  if (adminLang === "it") await expect(footer).toHaveText("Le modifiche hanno effetto immediato su tutto il portale aziendale.");
  else if (adminLang === "en") await expect(footer).toContainText("Changes take effect");
  else await expect(footer).not.toContainText("Changes take effect");

  // the default language is always selectable: its checkbox is locked
  const defaultCode = (await (await page.request.get("/api/admin/settings")).json()).defaultLanguage as string;
  await expect(page.getByTestId(`admin-language-enabled-${defaultCode}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-language-enabled-${defaultCode}`)).toBeChecked();

  for (const code of ["es", "fr", "de"]) await page.getByTestId(`admin-language-enabled-${code}`).uncheck();
  await page.getByTestId("admin-settings-save").click();
  await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).enabledLanguages).toEqual(["en", "it"]);

  // signed out: the selector lists the two languages
  const anon = await page.context().browser()!.newContext({ baseURL: BASE });
  const login = await anon.newPage();
  await login.goto("/login");
  const options = login.getByTestId("login-language").locator("option");
  await expect(options).toHaveCount(2);
  await anon.close();
});

test("with a single selectable language the sign-in selector disappears and the profile offers just that one", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } });
  expect((await setLanguages(page, "en", "en")).ok()).toBeTruthy();

  const anon = await page.context().browser()!.newContext({ baseURL: BASE });
  const login = await anon.newPage();
  await login.goto("/login");
  await expect(login.getByRole("button", { name: /sign in|accedi/i }).first()).toBeVisible();
  await expect(login.getByTestId("login-language")).toHaveCount(0);
  await anon.close();

  // a signed-in person sees the site in the default language even if their own was switched off
  await page.request.post("/api/auth/login", { data: { email: USERS.alex, password: PASSWORD } });
  await page.goto("/profile");
  await page.getByTestId("profile-tab-preferences").click();
  await expect(page.getByTestId("profile-language-cards").locator(":scope > div")).toHaveCount(1);
});
