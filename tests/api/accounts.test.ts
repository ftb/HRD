import { beforeAll, describe, expect, it } from "vitest";
import { Client, PASSWORD, USERS, employeeIdByEmail, loginAs, loginWith, planIdOfEmployee, reseed } from "./helpers";

// Reporting line (manager_id only), password reset by HR/administrators, assessments, audit log, demo help.

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client;
let ids: Record<"alex" | "priya" | "sarah" | "marcus" | "david" | "hr" | "admin", number>;

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex].map(loginAs));
  ids = {
    alex: await employeeIdByEmail(admin, USERS.alex),
    priya: await employeeIdByEmail(admin, USERS.priya),
    sarah: await employeeIdByEmail(admin, USERS.sarah),
    marcus: await employeeIdByEmail(admin, USERS.marcus),
    david: await employeeIdByEmail(admin, USERS.david),
    hr: await employeeIdByEmail(admin, USERS.hr),
    admin: await employeeIdByEmail(admin, USERS.admin),
  };
});

describe("reporting line", () => {
  const newEmployee = (extra: Record<string, unknown>) => ({
    name: "Test Person",
    email: `test.${Math.random().toString(36).slice(2)}@company.internal`,
    title: "Analyst",
    ...extra,
  });

  it("a manager written only as a name gives that person no access", async () => {
    // "Sarah Jenkins" typed as free text: before, a name prefix was enough to be treated as her manager
    const created = await hr.post("/api/employees", newEmployee({ managerName: "Sarah Jenkins (VP Engineering)" }));
    expect(created.status).toBe(201);
    expect(created.body.managerId).toBeNull();
    const detail = await sarah.get(`/api/employees/${created.body.id}`);
    expect(detail.status).toBe(403);
  });

  it("choosing the manager by id gives access to the profile and the plan", async () => {
    const created = await hr.post("/api/employees", newEmployee({ managerId: ids.sarah }));
    expect(created.status).toBe(201);
    expect(created.body.managerId).toBe(ids.sarah);
    expect(created.body.managerName).toContain("Sarah Jenkins");
    expect((await sarah.get(`/api/employees/${created.body.id}`)).status).toBe(200);
    expect((await marcus.get(`/api/employees/${created.body.id}`)).status).toBe(403);
  });

  it("changing the manager moves the access", async () => {
    const created = await hr.post("/api/employees", newEmployee({ managerId: ids.sarah }));
    const patch = await hr.patch(`/api/employees/${created.body.id}`, { managerId: ids.marcus });
    expect(patch.status).toBe(200);
    expect(patch.body.managerId).toBe(ids.marcus);
    expect((await sarah.get(`/api/employees/${created.body.id}`)).status).toBe(403);
    expect((await marcus.get(`/api/employees/${created.body.id}`)).status).toBe(200);

    const cleared = await hr.patch(`/api/employees/${created.body.id}`, { managerId: null });
    expect(cleared.body.managerId).toBeNull();
    expect((await marcus.get(`/api/employees/${created.body.id}`)).status).toBe(403);
  });

  it("rejects a manager that does not exist, or the person themselves", async () => {
    expect((await hr.post("/api/employees", newEmployee({ managerId: 999999 }))).status).toBe(400);
    expect((await hr.post("/api/employees", newEmployee({ managerId: "abc" }))).status).toBe(400);
    expect((await hr.patch(`/api/employees/${ids.alex}`, { managerId: ids.alex })).status).toBe(400);
  });

  it("only HR and administrators can change the reporting line", async () => {
    // the field is ignored for the employee themselves, and refused for others
    const own = await alex.patch(`/api/employees/${ids.alex}`, { managerId: ids.marcus, bio: "new bio" });
    expect(own.status).toBe(200);
    expect(own.body.managerId).toBe(ids.sarah);
    expect((await sarah.patch(`/api/employees/${ids.alex}`, { managerId: ids.sarah })).status).toBe(403);
  });
});

describe("assessments (competency scores)", () => {
  const score = { competencyId: 1, currentScore: 3, targetScore: 4 };

  it("the employee cannot assess themselves", async () => {
    expect((await alex.post(`/api/employees/${ids.alex}/competencies`, score)).status).toBe(403);
  });

  it("their manager, HR and administrators can", async () => {
    for (const c of [sarah, hr, admin]) {
      const res = await c.post(`/api/employees/${ids.alex}/competencies`, score);
      expect([200, 201]).toContain(res.status);
    }
  });

  it("another manager cannot", async () => {
    expect((await marcus.post(`/api/employees/${ids.alex}/competencies`, score)).status).toBe(403);
  });
});

describe("password reset by HR and administrators", () => {
  it("HR sets a temporary password that works once, shown in the response only", async () => {
    const res = await hr.post(`/api/employees/${ids.david}/reset-password`);
    expect(res.status).toBe(200);
    expect(typeof res.body.temporaryPassword).toBe("string");
    expect(res.body.temporaryPassword.length).toBeGreaterThanOrEqual(12);

    expect((await new Client().login(USERS.david, PASSWORD)).status).toBe(401);
    expect((await new Client().login(USERS.david, res.body.temporaryPassword)).status).toBe(200);
  });

  it("employees and managers cannot reset anyone's password", async () => {
    expect((await alex.post(`/api/employees/${ids.priya}/reset-password`)).status).toBe(403);
    expect((await sarah.post(`/api/employees/${ids.alex}/reset-password`)).status).toBe(403);
    expect((await alex.post(`/api/employees/${ids.alex}/reset-password`)).status).toBe(403);
  });

  it("HR cannot take over an administrator or another HR account, an administrator can", async () => {
    expect((await hr.post(`/api/employees/${ids.admin}/reset-password`)).status).toBe(403);
    expect((await hr.patch(`/api/employees/${ids.admin}`, { password: "new-password-123" })).status).toBe(403);
    expect((await new Client().login(USERS.admin)).status).toBe(200);

    const reset = await admin.post(`/api/employees/${ids.hr}/reset-password`);
    expect(reset.status).toBe(200);

    // The HR session that was open ended with the reset; signing in with the temporary password leads to
    // the forced change, which is done here so the rest of the file can go on with a working HR client.
    expect((await hr.get("/api/plans")).status).toBe(401);
    hr = await loginWith(USERS.hr, reset.body.temporaryPassword);
    const blocked = await hr.get("/api/plans");
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("PASSWORD_CHANGE_REQUIRED");
    expect((await hr.patch(`/api/employees/${ids.hr}`, { password: "hr-own-password-1" })).status).toBe(200);
    expect((await hr.get("/api/plans")).status).toBe(200);
  });

  it("an unknown employee is a 404", async () => {
    expect((await admin.post("/api/employees/999999/reset-password")).status).toBe(404);
  });

  it("anyone can still change their own password from the profile", async () => {
    const own = await alex.patch(`/api/employees/${ids.alex}`, { password: "my-new-password-1" });
    expect(own.status).toBe(200);
    expect((await new Client().login(USERS.alex, "my-new-password-1")).status).toBe(200);
  });
});

describe("audit log", () => {
  it("is for administrators only (HR does not have the Administration section)", async () => {
    expect((await alex.get("/api/admin/audit")).status).toBe(403);
    expect((await sarah.get("/api/admin/audit")).status).toBe(403);
    expect((await hr.get("/api/admin/audit")).status).toBe(403);
    expect((await admin.get("/api/admin/audit")).status).toBe(200);
  });

  it("records who changed a plan, with the new status but no free text", async () => {
    const planId = await planIdOfEmployee(admin, ids.alex);
    expect((await sarah.patch(`/api/plans/${planId}`, { status: "completed" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${planId}`, { status: "in_progress" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${planId}`, { status: "under_review" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${planId}`, { title: "A secret new title" })).status).toBe(200);
    expect((await hr.patch(`/api/plans/${planId}`, { status: "in_progress" })).status).toBe(200);

    const { body } = await admin.get("/api/admin/audit?entity=plan&limit=20");
    const status = body.entries.find((e: any) => e.action === "plan.update" && e.details?.status === "completed");
    expect(status.actorName).toBe("Sarah Jenkins");
    expect(status.entityId).toBe(planId);
    const title = body.entries.find((e: any) => e.action === "plan.update" && e.details?.fields?.includes("title"));
    expect(title.actorName).toMatch(/Rostova/);
    expect(JSON.stringify(body)).not.toContain("A secret new title");
  });

  it("records changes to people, tables and settings, never a password", async () => {
    await hr.patch(`/api/employees/${ids.priya}`, { password: "very-secret-pass-9" });
    await admin.post("/api/departments", { name: "Audit Dept", code: "AUD" });
    await admin.patch("/api/admin/settings", { key: "organization_name", value: "Audit Org" });

    const { body } = await admin.get("/api/admin/audit?limit=100");
    const actions = body.entries.map((e: any) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["employee.update", "department.create", "setting.update"]));
    expect(JSON.stringify(body)).not.toContain("very-secret-pass-9");
    expect(JSON.stringify(body)).not.toMatch(/scrypt\$/);
  });

  it("pages back with before, newest first", async () => {
    const first = (await admin.get("/api/admin/audit?limit=2")).body;
    expect(first.entries).toHaveLength(2);
    expect(first.entries[0].id).toBeGreaterThan(first.entries[1].id);
    const second = (await admin.get(`/api/admin/audit?limit=2&before=${first.nextBefore}`)).body;
    expect(second.entries[0].id).toBeLessThan(first.nextBefore);
  });
});

describe("demo login help", () => {
  it("gives the demo password in development, from the server and not from the page bundle", async () => {
    const res = await new Client().get("/api/demo");
    expect(res.status).toBe(200);
    expect(res.body.password).toBe(PASSWORD);
  });
});
