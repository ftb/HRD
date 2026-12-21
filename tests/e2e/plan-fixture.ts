import { expect, Page } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";

/**
 * Signatures are final, so e2e checks that need a signature still to give run on a plan made for the test:
 * a draft for Alex (manager: Sarah) with both signatures pending and two goals. Delete it at the end.
 * Both helpers sign in as HR (cookies of the page are replaced), so sign in as the person to test afterwards.
 *
 * A person has one plan in progress at a time, and Alex has one in the demo data: it is put under review (which does
 * not count) while the test plan exists, and brought back by deletePlan.
 */
const putAside: number[] = [];

export async function createDraftPlan(page: Page, title: string): Promise<number> {
  await page.context().clearCookies();
  const hr = await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  expect(hr.ok()).toBeTruthy();
  const employees = (await (await page.request.get("/api/employees")).json()) as { id: number; email: string }[];
  const alexId = employees.find((e) => e.email === USERS.alex)!.id;
  const plans = (await (await page.request.get("/api/plans")).json()) as { id: number; employeeId: number; status: string }[];
  for (const p of plans.filter((p) => p.employeeId === alexId && p.status === "in_progress")) {
    expect((await page.request.patch(`/api/plans/${p.id}`, { data: { status: "under_review" } })).ok()).toBeTruthy();
    putAside.push(p.id);
  }
  const created = await page.request.post("/api/plans", {
    data: {
      employeeId: alexId,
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
  for (const planId of putAside.splice(0)) await page.request.patch(`/api/plans/${planId}`, { data: { status: "in_progress" } });
}
