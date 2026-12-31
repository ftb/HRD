import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { createDraftPlan, deletePlan } from "./plan-fixture";

// A plan always has a planned end date: asked for when the plan is created, and kept when it is edited.

test("creating a plan needs the planned end date, which then shows on the plan", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  await page.goto("/");
  await page.getByTestId("app-topbar").getByTestId("nav-new-plan").click();
  await expect(page.getByTestId("create-plan-dialog")).toBeVisible();

  // person and role are filled in, the end date is not
  await page.getByTestId("plan-employee-search").fill("alex");
  await page.getByTestId("plan-employee-option").first().click();
  await page.getByTestId("plan-target-role").fill("Staff Engineer");

  const end = page.getByTestId("plan-end-date");
  await expect(end).toHaveValue("");
  await expect(end).toHaveAttribute("required", "");
  await expect(page.getByTestId("plan-start-date")).not.toHaveValue("");

  // Without the date nothing is sent.
  let posted = 0;
  page.on("request", (r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/plans" && posted++);
  await page.getByTestId("create-plan-submit").click();
  await expect(page.getByTestId("create-plan-dialog")).toBeVisible();
  expect(posted).toBe(0);

  // With the date the plan is created and shows it.
  await end.fill("2031-06-30");
  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/plans");
  await page.getByTestId("create-plan-submit").click();
  expect((await created).status()).toBe(201);
  const plans = (await (await page.request.get("/api/plans")).json()) as { id: number; targetCompletionDate: string }[];
  const mine = plans.filter((p) => p.targetCompletionDate === "2031-06-30");
  try {
    expect(mine).toHaveLength(1);
  } finally {
    for (const p of mine) await deletePlan(page, p.id);
  }
});

test("editing a plan: the planned end date can be changed but not left empty", async ({ page }) => {
  const id = await createDraftPlan(page, "End date e2e plan");
  try {
    await page.goto("/");
    await page.getByRole("heading", { name: "End date e2e plan", level: 3 }).click();
    await expect(page.getByTestId("plan-end-shown")).toBeVisible();

    await page.getByTestId("tab-vision").click();
    await page.getByTestId("edit-vision").click();
    const end = page.getByTestId("plan-end-date");
    await expect(end).toHaveValue("2027-06-30");
    await expect(end).toHaveAttribute("required", "");
    // Left empty, the form is not sent.
    await end.fill("");
    await page.getByTestId("save-vision").click();
    await expect(end).toBeVisible();
    expect((await (await page.request.get(`/api/plans/${id}`)).json()).targetCompletionDate).toBe("2027-06-30");

    await end.fill("2027-09-30");
    await page.getByTestId("save-vision").click();
    await expect(page.getByTestId("plan-end-shown")).toContainText(/30\/09\/2027|09\/30\/2027/);

    expect((await (await page.request.get(`/api/plans/${id}`)).json()).targetCompletionDate).toBe("2027-09-30");
  } finally {
    await deletePlan(page, id);
  }
});
