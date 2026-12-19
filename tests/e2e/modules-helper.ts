import { expect, Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

/** Switches the optional modules (1:1 meetings, recognitions) as the administrator; the run starts with both off. */
export async function setModules(page: Page, on: { oneToOne?: boolean; recognitions?: boolean }) {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email: USERS.admin, password: PASSWORD } })).ok()).toBeTruthy();
  const updates: { key: string; value: string }[] = [];
  if (on.oneToOne !== undefined) updates.push({ key: "feature_one_to_one", value: String(on.oneToOne) });
  if (on.recognitions !== undefined) updates.push({ key: "feature_recognitions", value: String(on.recognitions) });
  expect((await page.request.patch("/api/admin/settings", { data: { updates } })).ok()).toBeTruthy();
  await page.context().clearCookies();
}
