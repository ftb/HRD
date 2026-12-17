import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// "Il mio profilo" → how the notification emails arrive; the administration sets the hour of the summaries.

test.use({ viewport: { width: 1280, height: 900 } });

type PageT = import("@playwright/test").Page;
const signIn = (page: PageT, email: string) => page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

test("a person chooses a daily summary in the profile, and it stays chosen", async ({ page }) => {
  await signIn(page, USERS.alex);
  await page.goto("/profile");
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  const toggle = page.getByTestId("notify-email-toggle");
  await expect(toggle).toBeChecked();
  const mode = page.getByTestId("notify-email-mode");
  await expect(mode).toHaveValue("immediate");
  await mode.selectOption("daily");
  await expect(mode).toBeEnabled(); // saved: the select is free again

  await page.reload();
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  await expect(page.getByTestId("notify-email-mode")).toHaveValue("daily");

  // with the emails switched off there is nothing to choose
  await page.getByTestId("notify-email-toggle").click();
  await expect(page.getByTestId("notify-email-toggle")).not.toBeChecked();
  await expect(page.getByTestId("notify-email-mode")).toHaveCount(0);
  await page.getByTestId("notify-email-toggle").click();
  await expect(page.getByTestId("notify-email-mode")).toHaveValue("daily");

  await page.getByTestId("notify-email-mode").selectOption("immediate");
  await expect(page.getByTestId("notify-email-mode")).toBeEnabled();
  await page.reload();
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  await expect(page.getByTestId("notify-email-mode")).toHaveValue("immediate");
});

test("the administration changes the hour of the summaries", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/?tab=admin");
  // the form is filled from the stored settings when the page has loaded them: typing earlier would be overwritten
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-subtab-settings").click();
  await page.getByTestId("admin-digest-hour").fill("6");
  await page.getByTestId("admin-settings-save").click();
  await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).settingsMap.digest_hour).toBe("6");
  await page.request.patch("/api/admin/settings", { data: { key: "digest_hour", value: "8" } });
});
