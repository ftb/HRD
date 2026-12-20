import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// The HR Development role: given by the administrator in the directory; it opens Administration with the catalogs only.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = async (page: Page, email: string) => {
  await page.context().clearCookies();
  expect((await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
};

const idOf = async (page: Page, email: string) => {
  const list = await (await page.request.get("/api/employees")).json();
  return list.find((e: { email: string }) => e.email === email).id as number;
};

test("the administrator gives the role in the directory; the person gets the catalogs of Administration, not the rest", async ({ page }) => {
  await signIn(page, USERS.admin);
  const david = await idOf(page, USERS.david);
  const adminId = await idOf(page, USERS.admin);

  try {
    await page.goto("/?tab=employees");
    await page.waitForLoadState("networkidle");
    await page.getByTestId("directory-search").fill("David");

    await page.getByTestId(`role-${david}`).click();
    await expect(page.getByTestId("role-dialog")).toBeVisible();
    await expect(page.getByTestId("role-select")).toHaveValue("employee");
    await page.getByTestId("role-select").selectOption("hr_development");
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/employees/${david}`) && r.request().method() === "PATCH" && r.ok()),
      page.getByTestId("role-save").click(),
    ]);
    await expect(page.getByTestId("role-dialog")).toHaveCount(0);

    // one's own role cannot be changed: the choice is there, locked
    await page.getByTestId("directory-search").fill("");
    await page.getByTestId("directory-search").fill("Admin");
    await page.getByTestId(`role-${adminId}`).click();
    await expect(page.getByTestId("role-select")).toBeDisabled();
    await expect(page.getByTestId("role-save")).toBeDisabled();

    // the person: Administration is in the menu, with the five catalogs and none of the administrator's own tabs
    await signIn(page, USERS.david);
    await page.goto("/?tab=admin");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("nav-tab-admin")).toBeVisible();
    await expect(page.getByTestId("admin-subtabs").getByRole("button")).toHaveCount(5);
    for (const id of ["settings", "sso", "audit"]) await expect(page.getByTestId(`admin-subtab-${id}`)).toHaveCount(0);

    // and HR does not have Administration at all
    await signIn(page, USERS.hr);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("nav-tab-admin")).toHaveCount(0);

    // the administrator still has all eight
    await signIn(page, USERS.admin);
    await page.goto("/?tab=admin");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("admin-subtabs").getByRole("button")).toHaveCount(8);
  } finally {
    await signIn(page, USERS.admin);
    await page.request.patch(`/api/employees/${david}`, { data: { role: "employee" } });
  }
});
