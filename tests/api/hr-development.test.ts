import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

/**
 * The HR Development role: what HR can do, plus the catalogs of the Administration section (career blueprints, target
 * roles, competencies, departments, courses). Not the settings, the sign-in status, the activity log or the roles.
 */

let admin: Client, hr: Client, dev: Client, alex: Client;
let devId: number, alexId: number, adminId: number, hrId: number;

beforeAll(async () => {
  await reseed();
  [admin, hr, dev, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.david, USERS.alex].map(loginAs));
  devId = await employeeIdByEmail(admin, USERS.david);
  alexId = await employeeIdByEmail(admin, USERS.alex);
  adminId = await employeeIdByEmail(admin, USERS.admin);
  hrId = await employeeIdByEmail(admin, USERS.hr);
});

describe("giving the role", () => {
  it("before it, the person has no catalog rights", async () => {
    expect((await dev.post("/api/departments", { name: "Prima", code: "PRI" })).status).toBe(403);
    expect((await dev.get("/api/admin/targets")).status).toBe(403);
  });

  it("only an administrator gives a role", async () => {
    expect((await hr.patch(`/api/employees/${devId}`, { role: "hr_development" })).body.code).toBe("role_admin_only");
    expect((await dev.patch(`/api/employees/${devId}`, { role: "administrator" })).status).toBe(403);
    expect((await alex.patch(`/api/employees/${alexId}`, { role: "administrator" })).status).toBe(403);
    expect((await dev.get("/api/admin/targets")).status).toBe(403);
  });

  it("an unknown role is refused, and nobody changes their own", async () => {
    expect((await admin.patch(`/api/employees/${devId}`, { role: "superuser" })).body.code).toBe("role_invalid");
    expect((await admin.patch(`/api/employees/${adminId}`, { role: "hr" })).body.code).toBe("role_self");
    expect((await admin.patch(`/api/employees/${devId}`, { role: 5 })).status).toBe(400);
  });

  it("the administrator gives it, it counts at once and it is in the activity log", async () => {
    const res = await admin.patch(`/api/employees/${devId}`, { role: "hr_development" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("hr_development");
    expect(res.body.password).toBeUndefined();
    // the session the person already had sees the new role: it is read from the database on every request
    expect((await dev.get("/api/admin/targets")).status).toBe(200);
    const { body } = await admin.get(`/api/admin/audit?entity=employee&limit=20`);
    const entry = body.entries.find((e: any) => e.action === "employee.role_change" && e.details?.to === "hr_development");
    expect(entry?.details).toMatchObject({ from: "employee", to: "hr_development" });
    // the same role again is not an error
    expect((await admin.patch(`/api/employees/${devId}`, { role: "hr_development" })).status).toBe(200);
  });
});

describe("what HR Development can do", () => {
  it("everything HR can: analytics, talent, directory, a password reset for a colleague", async () => {
    expect((await dev.get("/api/analytics")).status).toBe(200);
    expect((await dev.get("/api/talent")).status).toBe(200);
    expect((await dev.get("/api/employees")).status).toBe(200);
    expect((await dev.post(`/api/employees/${alexId}/reset-password`)).status).toBe(200);
    // ...and like HR, not for administrators or HR
    expect((await dev.post(`/api/employees/${adminId}/reset-password`)).status).toBe(403);
    expect((await dev.post(`/api/employees/${hrId}/reset-password`)).status).toBe(403);
  });

  it("manages departments, competencies, target roles, blueprints and courses", async () => {
    const dept = await dev.post("/api/departments", { name: "Sviluppo HR", code: "HRD" });
    expect(dept.status).toBeLessThan(300);
    const id = dept.body.id;
    expect((await dev.patch(`/api/departments/${id}`, { name: "Sviluppo HR 2" })).status).toBeLessThan(300);

    const comp = await dev.post("/api/competencies", { name: "Mentoring", category: "Soft", description: "Guidare altre persone" });
    expect(comp.status).toBeLessThan(300);
    expect((await dev.patch(`/api/competencies/${comp.body.id}`, { description: "Guidare altre persone nella crescita" })).status).toBeLessThan(300);
    expect((await dev.delete(`/api/competencies/${comp.body.id}`)).status).toBeLessThan(300);

    const target = await dev.post("/api/admin/targets", { title: "Head of Mentoring", department: "Sviluppo HR 2" });
    expect(target.status).toBeLessThan(300);
    expect((await dev.get("/api/admin/targets")).status).toBe(200);
    expect((await dev.delete(`/api/admin/targets/${target.body.id}`)).status).toBeLessThan(300);

    const bp = await dev.post("/api/admin/blueprints", {
      name: "Modello HR Dev",
      targetRole: "Lead",
      departmentName: "Engineering & Tech",
      goals: [{ title: "Primo obiettivo", frameworkCategory: "experiential_70" }],
    });
    expect(bp.status).toBeLessThan(300);
    expect((await dev.delete(`/api/admin/blueprints/${bp.body.id}`)).status).toBeLessThan(300);

    const course = await dev.post("/api/courses", { title: "Corso HR Dev", provider: "Interno" });
    expect(course.status).toBeLessThan(300);
    expect((await dev.patch(`/api/courses/${course.body.id}`, { title: "Corso HR Dev 2" })).status).toBeLessThan(300);
    expect((await dev.delete(`/api/courses/${course.body.id}`)).status).toBeLessThan(300);

    expect((await dev.delete(`/api/departments/${id}`)).status).toBeLessThan(300);
  });
});

describe("what stays with the administrator", () => {
  it("settings, activity log, sign-in status, reminders and roles", async () => {
    expect((await dev.patch("/api/admin/settings", { key: "organization_name", value: "Non da HR Dev" })).status).toBe(403);
    expect((await dev.get("/api/admin/audit")).status).toBe(403);
    expect((await dev.get("/api/admin/sso-status")).status).toBe(403);
    expect((await dev.post("/api/admin/notifications/scan")).status).toBe(403);
    expect((await dev.post("/api/admin/notifications/digest", { kind: "daily" })).status).toBe(403);
    expect((await dev.patch(`/api/employees/${alexId}`, { role: "hr" })).status).toBe(403);
  });

  it("HR still does not edit the catalogs", async () => {
    expect((await hr.post("/api/departments", { name: "No", code: "NO" })).status).toBe(403);
    expect((await hr.get("/api/admin/targets")).status).toBe(403);
  });
});

describe("taking the role away", () => {
  it("the catalog rights are gone at once", async () => {
    expect((await admin.patch(`/api/employees/${devId}`, { role: "employee" })).body.role).toBe("employee");
    expect((await dev.post("/api/departments", { name: "Dopo", code: "DOP" })).status).toBe(403);
    expect((await dev.get("/api/analytics")).status).toBe(403);
  });
});
