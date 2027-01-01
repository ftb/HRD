import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { useEnglishUi } from "./locale";

test.beforeEach(async ({ page }) => {
  await useEnglishUi(page);
});

// A person has one plan in progress at a time: the last signature that would start a second one is refused and
// the page says why.

async function login(page: Page, email: string) {
  const res = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
}

test("the last signature of a second plan is refused while another one is in progress", async ({ page }) => {
  // Alex has a plan in progress in the demo data: HR drafts another one
  await login(page, USERS.hr);
  const employees = (await (await page.request.get("/api/employees")).json()) as { id: number; email: string }[];
  const alexId = employees.find((e) => e.email === USERS.alex)!.id;
  const created = await page.request.post("/api/plans", {
    data: { employeeId: alexId, title: "Second plan e2e", targetRole: "Lead", targetCompletionDate: "2027-06-30" },
  });
  expect(created.status()).toBe(201);
  const planId = (await created.json()).id as number;

  try {
    // the manager signs first (no refusal yet: the plan only starts with the second signature)
    await page.context().clearCookies();
    await login(page, USERS.sarah);
    expect((await page.request.patch(`/api/plans/${planId}`, { data: { managerSignoff: true } })).ok()).toBeTruthy();

    // the employee signs last, from the page
    await page.context().clearCookies();
    await login(page, USERS.alex);
    await page.goto("/");
    await page.getByRole("heading", { name: "Second plan e2e", level: 3 }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("employee-sign").click();

    await expect(page.getByTestId("plan-update-error")).toBeVisible();
    await expect(page.getByTestId("employee-signature")).not.toContainText(/Signed on|Firmato il/);
    await expect(page.getByTestId("draft-hint")).toBeVisible();

    // nothing was recorded and the plan is still a draft
    const plan = await (await page.request.get(`/api/plans/${planId}`)).json();
    expect(plan.status).toBe("draft");
    expect(plan.employeeSignoff).toBeFalsy();
  } finally {
    await page.context().clearCookies();
    await login(page, USERS.hr);
    await page.request.delete(`/api/plans/${planId}`);
  }
});
