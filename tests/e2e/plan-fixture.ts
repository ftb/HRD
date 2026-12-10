import { expect, Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

/**
 * Signatures are final, so e2e checks that need a signature still to give run on a plan made for the test:
 * a draft for Alex (manager: Sarah) with both signatures pending and two goals. Delete it at the end.
 * Both helpers sign in as HR (cookies of the page are replaced), so sign in as the person to test afterwards.
 */
export async function createDraftPlan(page: Page, title: string): Promise<number> {
  await page.context().clearCookies();
  const hr = await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  expect(hr.ok()).toBeTruthy();
  const employees = (await (await page.request.get("/api/employees")).json()) as { id: number; email: string }[];
  const created = await page.request.post("/api/plans", {
    data: {
      employeeId: employees.find((e) => e.email === USERS.alex)!.id,
      title,
      targetRole: "Lead",
      targetCompletionDate: "2027-06-30",
      goals: [{ title: "Goal A" }, { title: "Goal B" }],
    },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id as number;
}

export async function deletePlan(page: Page, id: number) {
  await page.context().clearCookies();
  await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  await page.request.delete(`/api/plans/${id}`);
}
