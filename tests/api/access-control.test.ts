import { beforeAll, describe, expect, it } from "vitest";
import { Client, Res, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

const denied = (r: Res) => expect([401, 403]).toContain(r.status);

beforeAll(reseed);

describe("anonymous requests", () => {
  const anon = new Client();

  it("health is public", async () => {
    expect((await anon.get("/api/health")).status).toBe(200);
  });

  it.each([
    "/api/plans",
    "/api/plans/1",
    "/api/employees",
    "/api/employees/1",
    "/api/departments",
    "/api/competencies",
    "/api/courses",
    "/api/analytics",
    "/api/admin/targets",
    "/api/admin/blueprints",
    "/api/admin/audit",
  ])("GET %s requires a session", async (path) => {
    expect((await anon.get(path)).status).toBe(401);
  });

  it.each([
    ["POST", "/api/plans"],
    ["PATCH", "/api/plans/1"],
    ["DELETE", "/api/plans/1"],
    ["POST", "/api/plans/1/goals"],
    ["POST", "/api/plans/1/reviews"],
    ["PATCH", "/api/goals/1"],
    ["DELETE", "/api/goals/1"],
    ["POST", "/api/employees"],
    ["PATCH", "/api/employees/1"],
    ["POST", "/api/employees/1/competencies"],
    ["POST", "/api/departments"],
    ["PATCH", "/api/departments/1"],
    ["DELETE", "/api/departments/1"],
    ["POST", "/api/competencies"],
    ["PATCH", "/api/competencies/1"],
    ["DELETE", "/api/competencies/1"],
    ["POST", "/api/courses"],
    ["PATCH", "/api/courses/1"],
    ["DELETE", "/api/courses/1"],
    ["POST", "/api/admin/targets"],
    ["PATCH", "/api/admin/targets/1"],
    ["DELETE", "/api/admin/targets/1"],
    ["POST", "/api/admin/blueprints"],
    ["PATCH", "/api/admin/blueprints/1"],
    ["DELETE", "/api/admin/blueprints/1"],
    ["PATCH", "/api/admin/settings"],
    ["POST", "/api/employees/1/reset-password"],
  ])("%s %s is denied", async (method, path) => {
    denied(await anon.request(method, path, {}));
  });
});

describe("sections reserved to HR and administrators", () => {
  // analytics, competency matrix, course catalog, staff directory, departments, administration tables
  const paths = [
    "/api/analytics",
    "/api/competencies",
    "/api/courses",
    "/api/departments",
    "/api/employees",
    "/api/admin/blueprints",
    "/api/admin/targets",
    "/api/admin/audit",
  ];

  it.each(["alex", "sarah"] as const)("%s gets 403 on every one of them", async (who) => {
    const c = await loginAs(USERS[who]);
    for (const path of paths) {
      const res = await c.get(path);
      expect(res.status, `${who} GET ${path}`).toBe(403);
      expect(JSON.stringify(res.body), `${who} GET ${path}`).not.toMatch(/budget|scrypt|salary/i);
    }
  });

  // Administration is the administrator's alone: HR has the other sections, and still reads the blueprints it needs to create a plan.
  const adminOnly = ["/api/admin/targets", "/api/admin/audit", "/api/admin/sso-status"];

  it("the administrator can read all of them", async () => {
    const c = await loginAs(USERS.admin);
    for (const path of [...paths, "/api/admin/sso-status"]) {
      expect((await c.get(path)).status, `admin GET ${path}`).toBe(200);
    }
  });

  it("HR can read all of them except the ones of the Administration section", async () => {
    const c = await loginAs(USERS.hr);
    for (const path of paths.filter((p) => !adminOnly.includes(p))) {
      expect((await c.get(path)).status, `hr GET ${path}`).toBe(200);
    }
    for (const path of adminOnly) {
      const res = await c.get(path);
      expect(res.status, `hr GET ${path}`).toBe(403);
    }
  });

  it("employees and managers still have what they need: their plans, their profile, the public settings", async () => {
    for (const who of ["alex", "sarah"] as const) {
      const c = await loginAs(USERS[who]);
      expect((await c.get("/api/plans")).status).toBe(200);
      expect((await c.get("/api/auth/me")).status).toBe(200);
      expect((await c.get("/api/admin/settings")).status).toBe(200);
      const me = (await c.get("/api/auth/me")).body.user;
      expect((await c.get(`/api/employees/${me.id}`)).status).toBe(200);
    }
  });
});

describe("seed endpoint", () => {
  it("has no GET handler", async () => {
    expect((await new Client().get("/api/seed")).status).toBe(405);
  });

  it("cannot be run anonymously once the database has data", async () => {
    expect((await new Client().post("/api/seed")).status).toBe(401);
  });

  it.each(["alex", "sarah", "hr"] as const)("cannot be run by %s (administrators only)", async (who) => {
    const res = await (await loginAs(USERS[who])).post("/api/seed");
    expect(res.status).toBe(403);
  });

  it("data survives the refused attempts", async () => {
    const admin = await loginAs(USERS.admin);
    expect((await admin.get("/api/employees")).body.length).toBeGreaterThan(5);
  });
});

describe("admin-only mutations are refused to employees and managers", () => {
  const calls: [string, string, unknown][] = [
    ["POST", "/api/departments", { name: "Nope", code: "NOPE" }],
    ["PATCH", "/api/departments/1", { name: "Renamed" }],
    ["DELETE", "/api/departments/1", undefined],
    ["POST", "/api/competencies", { name: "Nope", category: "technical" }],
    ["POST", "/api/courses", { title: "Nope", provider: "Nope" }],
    ["POST", "/api/admin/targets", { name: "Nope" }],
    ["POST", "/api/admin/blueprints", { name: "Nope" }],
    ["PATCH", "/api/admin/settings", { defaultLanguage: "it" }],
    ["POST", "/api/employees", { name: "N", email: "n@x.it", password: "longenough1" }],
  ];

  it.each(["alex", "sarah"] as const)("%s", async (who) => {
    const c = await loginAs(USERS[who]);
    for (const [method, path, body] of calls) {
      const res = await c.request(method, path, body ?? {});
      expect(res.status, `${who} ${method} ${path}`).toBe(403);
    }
  });
});

describe("reference data is managed in Administration, so by administrators only", () => {
  it("an administrator creates and deletes a department", async () => {
    const admin = await loginAs(USERS.admin);
    const created = await admin.post("/api/departments", { name: "Test Dept", code: "TST" });
    expect(created.status).toBeLessThan(300);
    const id = created.body.id;
    expect(id).toBeTypeOf("number");
    expect((await admin.delete(`/api/departments/${id}`)).status).toBeLessThan(300);
  });

  it("deleting a department keeps its people, who are left without a department", async () => {
    const admin = await loginAs(USERS.admin);
    const dept = (await admin.post("/api/departments", { name: "Da chiudere", code: "CLS" })).body.id;
    const person = await admin.post("/api/employees", { name: "Persona Reparto", email: `reparto.${Math.random().toString(36).slice(2)}@company.internal`, title: "Analyst", departmentId: dept });
    expect(person.status).toBe(201);
    expect((await admin.delete(`/api/departments/${dept}`)).status).toBeLessThan(300);
    const after = await admin.get(`/api/employees/${person.body.id}`);
    expect(after.status).toBe(200);
    expect(after.body.departmentId).toBeNull();
  });

  it("HR cannot change departments, competencies, blueprints or target roles", async () => {
    const admin = await loginAs(USERS.admin);
    const hr = await loginAs(USERS.hr);
    const dept = (await admin.post("/api/departments", { name: "Solo admin", code: "SOLO" })).body.id;
    expect((await hr.post("/api/departments", { name: "No", code: "NO" })).status).toBe(403);
    expect((await hr.patch(`/api/departments/${dept}`, { name: "Cambiato" })).status).toBe(403);
    expect((await hr.delete(`/api/departments/${dept}`)).status).toBe(403);
    expect((await hr.post("/api/competencies", { name: "No", category: "Tecnica" })).status).toBe(403);
    expect((await hr.delete("/api/competencies/1")).status).toBe(403);
    expect((await hr.post("/api/admin/blueprints", { name: "No", targetRole: "x", departmentId: dept })).status).toBe(403);
    expect((await hr.post("/api/admin/targets", { title: "No", departmentId: dept })).status).toBe(403);
    expect((await hr.patch("/api/courses/1", { title: "No" })).status).toBe(403);
    expect((await hr.delete("/api/courses/1")).status).toBe(403);
    expect((await admin.delete(`/api/departments/${dept}`)).status).toBeLessThan(300);
  });
});

describe("employee data", () => {
  it("never exposes password hashes", async () => {
    for (const who of ["admin", "hr"] as const) {
      const list = await (await loginAs(USERS[who])).get("/api/employees");
      expect(JSON.stringify(list.body), who).not.toMatch(/scrypt\$/);
      expect(list.body.every((e: any) => !("password" in e)), who).toBe(true);
    }
    for (const who of ["sarah", "alex"] as const) {
      const c = await loginAs(USERS[who]);
      const me = (await c.get("/api/auth/me")).body.user;
      const profile = await c.get(`/api/employees/${me.id}`);
      expect(JSON.stringify(profile.body), who).not.toMatch(/scrypt\$/);
      expect("password" in profile.body, who).toBe(false);
    }
  });

  it("the staff list shows contact details to HR and administrators", async () => {
    const admin = await loginAs(USERS.admin);
    const alexId = await employeeIdByEmail(admin, USERS.alex);
    for (const who of ["admin", "hr"] as const) {
      const list = (await (await loginAs(USERS[who])).get<any[]>("/api/employees")).body;
      expect(list.find((e) => e.id === alexId).phone).toBeTruthy();
    }
  });

  it("a profile is readable by the employee, their manager, HR and administrators only", async () => {
    const admin = await loginAs(USERS.admin);
    const alexId = await employeeIdByEmail(admin, USERS.alex);
    const allowed = { alex: "self", sarah: "their manager", hr: "HR", admin: "administrator" } as const;
    for (const [who, why] of Object.entries(allowed)) {
      const res = await (await loginAs(USERS[who as keyof typeof USERS])).get(`/api/employees/${alexId}`);
      expect(res.status, why).toBe(200);
      expect(res.body.phone, why).toBeTruthy();
    }
    // a colleague and another team's manager get nothing, so ids cannot be walked to list the staff
    for (const who of ["priya", "marcus", "david"] as const) {
      const res = await (await loginAs(USERS[who])).get(`/api/employees/${alexId}`);
      expect(res.status, who).toBe(403);
      expect(JSON.stringify(res.body), who).not.toMatch(/alex|phone|email/i);
    }
  });

  it("the profile of the employee's own plans and competencies comes with the profile", async () => {
    const admin = await loginAs(USERS.admin);
    const alexId = await employeeIdByEmail(admin, USERS.alex);
    const asAlex = await (await loginAs(USERS.alex)).get(`/api/employees/${alexId}`);
    expect(asAlex.body.developmentPlans.length).toBeGreaterThan(0);
  });

  it("employees can edit their own profile and nobody else's", async () => {
    const admin = await loginAs(USERS.admin);
    const alexId = await employeeIdByEmail(admin, USERS.alex);
    const priyaId = await employeeIdByEmail(admin, USERS.priya);
    const alex = await loginAs(USERS.alex);

    expect((await alex.patch(`/api/employees/${alexId}`, { bio: "Updated bio" })).status).toBe(200);
    expect((await alex.get(`/api/employees/${alexId}`)).body.bio).toBe("Updated bio");
    expect((await alex.patch(`/api/employees/${priyaId}`, { bio: "Hacked" })).status).toBe(403);
  });

  it("an employee cannot change their own role or employment status", async () => {
    const alex = await loginAs(USERS.alex);
    const me = (await alex.get("/api/auth/me")).body.user;
    const before = (await alex.get(`/api/employees/${me.id}`)).body;

    await alex.patch(`/api/employees/${me.id}`, { role: "administrator", status: "inactive", bio: "x" });

    const after = (await alex.get(`/api/employees/${me.id}`)).body;
    expect(after.role).toBe("employee");
    expect(after.status).toBe(before.status);
    expect((await alex.post("/api/departments", { name: "X", code: "XX" })).status).toBe(403);
  });

  it("a changed password works for the next login and the old one stops working", async () => {
    const david = await loginAs(USERS.david);
    const me = (await david.get("/api/auth/me")).body.user;
    expect((await david.patch(`/api/employees/${me.id}`, { password: "short" })).status).toBe(400);
    expect((await david.patch(`/api/employees/${me.id}`, { password: "a-new-password-1" })).status).toBe(200);

    expect((await new Client().login(USERS.david, "a-new-password-1")).status).toBe(200);
    expect((await new Client().login(USERS.david)).status).toBe(401);
  });
});
