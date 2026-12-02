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
  ])("%s %s is denied", async (method, path) => {
    denied(await anon.request(method, path, {}));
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

describe("HR can manage reference data", () => {
  it("creates and deletes a department", async () => {
    const hr = await loginAs(USERS.hr);
    const created = await hr.post("/api/departments", { name: "Test Dept", code: "TST" });
    expect(created.status).toBeLessThan(300);
    const id = created.body.id;
    expect(id).toBeTypeOf("number");
    expect((await hr.delete(`/api/departments/${id}`)).status).toBeLessThan(300);
  });
});

describe("employee data", () => {
  it("never exposes password hashes", async () => {
    for (const who of ["admin", "hr", "sarah", "alex"] as const) {
      const c = await loginAs(USERS[who]);
      const list = await c.get("/api/employees");
      expect(JSON.stringify(list.body), who).not.toMatch(/scrypt\$/);
      expect(list.body.every((e: any) => !("password" in e)), who).toBe(true);
    }
  });

  it("hides phone and location of colleagues but shows them to self, manager, HR", async () => {
    const alexId = await employeeIdByEmail(await loginAs(USERS.admin), USERS.alex);

    const asAlex = (await (await loginAs(USERS.alex)).get<any[]>("/api/employees")).body;
    const asPriya = (await (await loginAs(USERS.priya)).get<any[]>("/api/employees")).body;
    const asSarah = (await (await loginAs(USERS.sarah)).get<any[]>("/api/employees")).body;
    const asMarcus = (await (await loginAs(USERS.marcus)).get<any[]>("/api/employees")).body;
    const asHr = (await (await loginAs(USERS.hr)).get<any[]>("/api/employees")).body;
    const pick = (list: any[]) => list.find((e) => e.id === alexId);

    expect(pick(asAlex).phone).toBeTruthy(); // self
    expect(pick(asSarah).phone).toBeTruthy(); // their manager
    expect(pick(asHr).phone).toBeTruthy(); // HR
    expect(pick(asPriya).phone).toBeNull(); // a colleague
    expect(pick(asPriya).location).toBeNull();
    expect(pick(asMarcus).phone).toBeNull(); // another team's manager
  });

  it("a colleague gets a stripped profile: no contact details, competencies or plans", async () => {
    const admin = await loginAs(USERS.admin);
    const alexId = await employeeIdByEmail(admin, USERS.alex);

    const asPriya = await (await loginAs(USERS.priya)).get(`/api/employees/${alexId}`);
    expect(asPriya.status).toBe(200);
    expect(asPriya.body.phone).toBeNull();
    expect(asPriya.body.location).toBeNull();
    expect(asPriya.body.competencies).toEqual([]);
    expect(asPriya.body.developmentPlans).toEqual([]);

    const asAlex = await (await loginAs(USERS.alex)).get(`/api/employees/${alexId}`);
    expect(asAlex.body.phone).toBeTruthy();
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
