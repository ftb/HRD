import { expect, Page, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

// Signatures in the plan: asked once (with a confirmation), shown with their date, and then final.

// The page speaks the language chosen by the system settings; these match the English and Italian texts.
const PENDING = /Pending|In Sospeso/;
const SIGNED_ON = /Signed on|Firmato il/;
const DATE = /\d{2}[/.]\d{2}[/.]\d{4}/;

async function login(page: Page, email: string) {
  const res = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
}

test("the employee signs once, the date is shown and the signature cannot be taken back", async ({ page }) => {
  // HR creates a plan for Alex; it is a draft until both have signed
  await login(page, USERS.hr);
  const employees = (await (await page.request.get("/api/employees")).json()) as { id: number; email: string }[];
  const alexId = employees.find((e) => e.email === USERS.alex)!.id;
  const created = await page.request.post("/api/plans", { data: { employeeId: alexId, title: "Signature e2e", targetRole: "Lead", targetCompletionDate: "2027-06-30" } });
  expect(created.status()).toBe(201);
  const planId = (await created.json()).id as number;

  try {
    await page.context().clearCookies();
    await login(page, USERS.alex);
    await page.goto("/");
    await page.getByRole("heading", { name: "Signature e2e", level: 3 }).click();

    const mine = page.getByTestId("employee-signature");
    const sign = page.getByRole("button", { name: /Emp Sign-off|Firma Dipendente|Firma Empl/ });
    await expect(page.getByTestId("draft-hint")).toBeVisible();
    await expect(mine).toContainText(PENDING);

    // declining the confirmation signs nothing
    page.once("dialog", (d) => d.dismiss());
    await sign.click();
    await expect(mine).toContainText(PENDING);

    // accepting signs, shows today's date and locks the button
    page.once("dialog", (d) => d.accept());
    await sign.click();
    await expect(mine).toContainText(SIGNED_ON);
    await expect(mine).toContainText(DATE);
    await expect(sign).toBeDisabled();
    await expect(page.getByTestId("draft-hint")).toBeVisible(); // the manager has not signed yet

    // the server refuses to take it back too
    const withdraw = await page.request.patch(`/api/plans/${planId}`, { data: { employeeSignoff: false } });
    expect(withdraw.status()).toBe(409);

    // the manager signs: the plan starts and the draft note goes away
    await page.context().clearCookies();
    await login(page, USERS.sarah);
    expect((await page.request.patch(`/api/plans/${planId}`, { data: { managerSignoff: true } })).ok()).toBeTruthy();
    await page.goto("/");
    await page.getByRole("heading", { name: "Signature e2e", level: 3 }).click();
    await expect(page.getByTestId("manager-signature")).toContainText(SIGNED_ON);
    await expect(page.getByTestId("employee-signature")).toContainText(SIGNED_ON);
    await expect(page.getByTestId("draft-hint")).toHaveCount(0);
  } finally {
    await page.context().clearCookies();
    await login(page, USERS.hr);
    await page.request.delete(`/api/plans/${planId}`);
  }
});
