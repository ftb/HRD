import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

// Staff directory, competency matrix, course catalog and Administration: the search box sits below the tabs, and the tabs wrap instead of scrolling
// sideways (no scroll bar under them).

async function open(page: Page, email: string, tab: string) {
  await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  await page.goto(`/?tab=${tab}`);
}

const VIEWS = [
  { tab: "employees", bar: "directory-filters", search: "directory-search", user: USERS.hr },
  { tab: "competencies", bar: "competencies-filters", search: "competencies-search", user: USERS.hr },
  { tab: "catalog", bar: "courses-filters", search: "courses-search", user: USERS.hr },
  { tab: "admin", bar: "admin-subtabs", search: "admin-search", user: USERS.admin },
] as const;

for (const width of [1400, 1024, 390]) {
  for (const { tab, bar, search, user } of VIEWS) {
    test(`${tab}: search below the tabs, no scroll bar under them (${width}px wide)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, user, tab);
      const tabs = page.getByTestId(bar);
      const box = page.getByTestId(search);
      await expect(tabs).toBeVisible();
      await expect(box).toBeVisible();

      const t = (await tabs.boundingBox())!;
      const s = (await box.boundingBox())!;
      expect(s.y).toBeGreaterThanOrEqual(t.y + t.height - 1);

      const overflow = await tabs.evaluate((el) => ({ scroll: el.scrollWidth - el.clientWidth, x: getComputedStyle(el).overflowX }));
      expect(overflow.scroll).toBeLessThanOrEqual(0);
      expect(overflow.x).toBe("visible");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

test("the search still filters", async ({ page }) => {
  await open(page, USERS.hr, "employees");
  const before = await page.getByTestId("directory-search").inputValue();
  expect(before).toBe("");
  await page.getByTestId("directory-search").fill("zzzz-nobody");
  await expect(page.getByText("No employees match your search.")).toBeVisible();
});
