import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

test("a person makes a calendar link in the profile, uses it, replaces it and removes it", async ({ page, request }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.alex, password: PASSWORD } });
  await page.goto("/profile");
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  await expect(page.getByTestId("calendar-feed")).toBeVisible();
  await expect(page.getByTestId("calendar-feed-remove")).toHaveCount(0);

  await page.getByTestId("calendar-feed-make").click();
  const url = (await page.getByTestId("calendar-feed-url").textContent())!.trim();
  expect(url).toMatch(/\/api\/calendar\/cal_[A-Za-z0-9_-]{43}\.ics$/);
  await expect(page.getByTestId("calendar-feed-webcal")).toHaveAttribute("href", /^webcal:/);
  const path = new URL(url).pathname;
  const feed = await request.get(path, { headers: { "x-forwarded-for": "10.55.1.1" } });
  expect(feed.status()).toBe(200);
  expect(await feed.text()).toContain("BEGIN:VCALENDAR");

  // after a reload the link is gone from the page for good, but the state says there is one
  await page.reload();
  await page.getByTestId("profile-tabs").getByRole("button").nth(2).click();
  await expect(page.getByTestId("calendar-feed-url")).toHaveCount(0);
  await expect(page.getByTestId("calendar-feed-state")).toContainText(/active|attivo/i);

  // a new link replaces the old one
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("calendar-feed-make").click();
  await expect(page.getByTestId("calendar-feed-url")).toBeVisible();
  expect((await request.get(path, { headers: { "x-forwarded-for": "10.55.1.2" } })).status()).toBe(404);

  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("calendar-feed-remove").click();
  await expect(page.getByTestId("calendar-feed-remove")).toHaveCount(0);
  expect((await page.request.get("/api/calendar-feed")).ok()).toBe(true);
  expect((await (await page.request.get("/api/calendar-feed")).json()).exists).toBe(false);
});
