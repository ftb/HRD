import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Talent section: the 9-box with rating, the retention list, the manager's view limited to the team, and the
// two optional parts (pools, succession) that appear only when switched on in the settings.

test.use({ viewport: { width: 1280, height: 900 } });

type PageT = import("@playwright/test").Page;
const signIn = (page: PageT, email: string) => page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

async function idOf(page: PageT, email: string): Promise<number> {
  const list = await (await page.request.get("/api/employees")).json();
  return list.find((e: { email: string }) => e.email === email).id;
}

async function setFeatures(page: PageT, pools: boolean, succession: boolean) {
  await signIn(page, USERS.admin);
  const res = await page.request.patch("/api/admin/settings", {
    data: { updates: [{ key: "feature_talent_pools", value: String(pools) }, { key: "feature_succession", value: String(succession) }] },
  });
  expect(res.status()).toBe(200);
}

test("HR rates a person in the 9-box and finds them in the right box and in the retention list", async ({ page }) => {
  await setFeatures(page, false, false);
  await signIn(page, USERS.hr);
  const davidId = await idOf(page, USERS.david);
  await page.request.delete(`/api/employees/${davidId}/talent`);

  await page.goto("/");
  await page.getByTestId("nav-tab-talent").click();
  await expect(page.getByTestId("talent-view")).toBeVisible();
  // without the optional parts there are only two sub-tabs
  await expect(page.getByTestId("talent-subtab-ninebox")).toBeVisible();
  await expect(page.getByTestId("talent-subtab-risk")).toBeVisible();
  await expect(page.getByTestId("talent-subtab-pools")).toHaveCount(0);
  await expect(page.getByTestId("talent-subtab-succession")).toHaveCount(0);

  // not rated yet: in the list to rate
  await page.getByTestId(`talent-unrated`).getByTestId(`talent-person-${davidId}`).click();
  await expect(page.getByTestId("talent-dialog")).toBeVisible();
  await page.getByTestId("talent-performance").selectOption("3");
  await page.getByTestId("talent-potential").selectOption("3");
  await page.getByTestId("talent-flightRisk").selectOption("3");
  await page.getByTestId("talent-lossImpact").selectOption("3");
  await page.getByTestId("talent-notes").fill("Offerta da un concorrente");
  await page.getByTestId("talent-save").click();
  await expect(page.getByTestId("talent-message")).toBeVisible();
  await page.getByTestId("talent-dialog-close").click();

  // top right box
  // the quadrant shows only the number; the names are in the modal
  await expect(page.getByTestId("ninebox-33").getByTestId(`talent-person-${davidId}`)).toHaveCount(0);
  await expect(page.getByTestId("ninebox-count-33")).toBeVisible();
  await expect(page.getByTestId("talent-unrated").getByTestId(`talent-person-${davidId}`)).toHaveCount(0);
  // an empty quadrant shows 0 and is not a button
  await expect(page.getByTestId("ninebox-count-11")).toHaveText("0");
  await expect(page.getByTestId("ninebox-count-11")).not.toHaveAttribute("type", "button");
  await page.getByTestId("ninebox-count-33").click();
  const members = page.getByTestId("ninebox-members-dialog");
  await expect(members).toBeVisible();
  await expect(members.getByTestId(`talent-person-${davidId}`)).toBeVisible();
  // the name opens the person's dialog; closing it returns to the list; the list closes on its own button
  await members.getByTestId(`talent-person-${davidId}`).click();
  await expect(page.getByTestId("talent-dialog")).toBeVisible();
  await page.getByTestId("talent-dialog-close").click();
  await expect(members).toBeVisible();
  await page.getByTestId("ninebox-members-close").click();
  await expect(members).toHaveCount(0);

  // first in the retention list
  await page.getByTestId("talent-subtab-risk").click();
  await expect(page.getByTestId(`risk-row-${davidId}`)).toBeVisible();
  expect(await page.getByTestId("talent-risk-list").locator("li").first().getAttribute("data-testid")).toBe(`risk-row-${davidId}`);

  // still there after a reload
  await page.reload();
  await page.getByTestId("nav-tab-talent").click();
  await page.getByTestId("ninebox-count-33").click();
  await expect(page.getByTestId("ninebox-members-dialog").getByTestId(`talent-person-${davidId}`)).toBeVisible();
  await page.request.delete(`/api/employees/${davidId}/talent`);
});

test("the rating can also be set from the staff directory CV, next to the attached document", async ({ page }) => {
  await signIn(page, USERS.hr);
  const alexId = await idOf(page, USERS.alex);
  await page.request.delete(`/api/employees/${alexId}/talent`);
  await page.goto("/");
  await page.getByTestId("nav-tab-employees").click();
  await page.getByTestId(`cv-${alexId}`).click();
  await expect(page.getByTestId("potential-assessment")).toBeVisible();
  const panel = page.getByTestId("talent-panel");
  await expect(panel).toBeVisible();
  await panel.getByTestId("talent-performance").selectOption("1");
  await panel.getByTestId("talent-potential").selectOption("3");
  await expect(panel.getByTestId("talent-position")).toContainText("Enigma");
  await panel.getByTestId("talent-save").click();
  await expect(panel.getByTestId("talent-message")).toBeVisible();
  const rated = await (await page.request.get(`/api/employees/${alexId}/talent`)).json();
  expect(rated.person.box).toBe("31");
  await page.request.delete(`/api/employees/${alexId}/talent`);
});

test("a manager sees only the team and no optional parts; an employee has no talent section", async ({ page }) => {
  await setFeatures(page, true, true);
  await signIn(page, USERS.sarah);
  const alexId = await (async () => {
    const list = await (await page.request.get("/api/talent")).json();
    return list.people.find((p: { name: string }) => p.name.includes("Alex")).id as number;
  })();
  await page.goto("/");
  await page.getByTestId("nav-tab-talent").click();
  await expect(page.getByTestId("talent-view")).toBeVisible();
  await expect(page.getByTestId(`talent-person-${alexId}`)).toBeVisible();
  await expect(page.getByTestId("talent-subtab-pools")).toHaveCount(0);
  await expect(page.getByTestId("talent-subtab-succession")).toHaveCount(0);

  // typing the address does not open the section for an employee
  await signIn(page, USERS.alex);
  await page.goto("/?tab=talent");
  await expect(page.getByTestId("talent-view")).toHaveCount(0);
  await expect(page.getByTestId("nav-tab-talent")).toHaveCount(0);
  await setFeatures(page, false, false);
});

test("pools and succession appear when switched on in the settings, and work", async ({ page }) => {
  await setFeatures(page, false, false);
  await signIn(page, USERS.admin);
  await page.goto("/?tab=admin");
  // the form is filled from the stored settings when the page has loaded them: ticking earlier would be overwritten
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-subtab-settings").click();
  await page.getByTestId("admin-feature-pools").check();
  await page.getByTestId("admin-feature-succession").check();
  await page.getByTestId("admin-settings-save").click();
  await expect.poll(async () => (await (await page.request.get("/api/admin/settings")).json()).settingsMap.feature_talent_pools).toBe("true");

  await page.getByTestId("nav-tab-talent").click();
  await expect(page.getByTestId("talent-subtab-pools")).toBeVisible();
  await expect(page.getByTestId("talent-subtab-succession")).toBeVisible();

  // a pool with a member
  const poolName = `Bacino ${Date.now()}`;
  await page.getByTestId("talent-subtab-pools").click();
  await page.getByTestId("pool-name").fill(poolName);
  await page.getByTestId("pool-create").click();
  const pool = page.getByTestId(/^pool-\d+$/).filter({ hasText: poolName });
  await expect(pool).toBeVisible();
  const select = pool.locator("select");
  await select.selectOption({ label: "Priya Patel" });
  await pool.getByRole("button", { name: /Aggiungi/ }).click();
  await expect(pool.locator('[data-testid*="-member-"]')).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await pool.getByRole("button", { name: /Elimina/ }).click();
  await expect(pool).toHaveCount(0);

  // a key role with a successor
  const roleTitle = `Ruolo ${Date.now()}`;
  await page.getByTestId("talent-subtab-succession").click();
  await page.getByTestId("role-title").fill(roleTitle);
  await page.getByTestId("role-create").click();
  const role = page.getByTestId(/^role-\d+$/).filter({ hasText: roleTitle });
  await expect(role).toBeVisible();
  await expect(role.locator('[data-testid$="-coverage"]')).toHaveText("Senza successore");
  await role.locator('select[data-testid$="-select"]').selectOption({ label: "Alex Rivera" });
  await role.locator('select[data-testid$="-new-readiness"]').selectOption("ready_now");
  await role.locator('button[data-testid$="-add"]').click();
  await expect(role.locator('[data-testid$="-coverage"]')).toHaveText("Coperto");
  page.once("dialog", (d) => d.accept());
  await role.locator('button[data-testid^="role-delete-"]').click();
  await expect(role).toHaveCount(0);

  // switched off again: the sub-tabs are gone
  await setFeatures(page, false, false);
  await signIn(page, USERS.hr);
  await page.goto("/");
  await page.getByTestId("nav-tab-talent").click();
  await expect(page.getByTestId("talent-subtab-ninebox")).toBeVisible();
  await expect(page.getByTestId("talent-subtab-pools")).toHaveCount(0);
});
