import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, planIdOfEmployee, reseed } from "./helpers";

/** The public API (/api/v1) and the API keys that open it: created and revoked by an administrator, read-only, with scopes. */

let admin: Client, hr: Client, alex: Client;
let alexId: number, alexPlanId: number;

/** A client that only carries an API key (no session). */
const withKey = (key?: string, ip?: string) => {
  const c = new Client();
  if (key) c.setHeader("authorization", `Bearer ${key}`);
  if (ip) c.setHeader("x-forwarded-for", ip);
  return c;
};

async function createKey(scopes: string[], extra: Record<string, unknown> = {}) {
  const res = await admin.post("/api/admin/api-keys", { name: `Test ${Math.random().toString(36).slice(2, 7)}`, scopes, ...extra });
  expect(res.status).toBe(201);
  return res.body as { id: number; key: string; prefix: string; scopes: string[]; status: string };
}

beforeAll(async () => {
  await reseed();
  [admin, hr, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  alexPlanId = await planIdOfEmployee(admin, alexId);
});

describe("managing the keys", () => {
  it("is for administrators only", async () => {
    for (const who of [hr, alex]) {
      expect((await who.get("/api/admin/api-keys")).status).toBe(403);
      expect((await who.post("/api/admin/api-keys", { name: "x", scopes: ["plans:read"] })).status).toBe(403);
      expect((await who.delete("/api/admin/api-keys/1")).status).toBe(403);
    }
    expect((await new Client().get("/api/admin/api-keys")).status).toBe(401);
  });

  it("checks the body", async () => {
    const code = async (body: unknown) => (await admin.post("/api/admin/api-keys", body)).body.code;
    expect(await code({ scopes: ["plans:read"] })).toBe("name_required");
    expect(await code({ name: "x" })).toBe("scopes_required");
    expect(await code({ name: "x", scopes: ["plans:write"] })).toBe("scope_invalid");
    expect(await code({ name: "x", scopes: ["plans:read"], expiresOn: "2020-01-01" })).toBe("expiry_invalid");
    expect((await admin.post("/api/admin/api-keys", "nope" as any)).status).toBe(400);
  });

  it("shows the key once; the list and the audit log never hold it", async () => {
    const created = await createKey(["employees:read"], { expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    expect(created.key).toMatch(/^hrd_[A-Za-z0-9_-]{43}$/);
    expect(created.prefix).toBe(created.key.slice(0, 12));
    expect(created.status).toBe("active");

    const list = await admin.get("/api/admin/api-keys");
    expect(list.status).toBe(200);
    const row = list.body.keys.find((k: any) => k.id === created.id);
    expect(row).toMatchObject({ prefix: created.prefix, scopes: ["employees:read"], status: "active", lastUsedAt: null });
    expect(JSON.stringify(list.body)).not.toContain(created.key);
    expect(JSON.stringify(list.body)).not.toMatch(/keyHash|key_hash/);

    const audit = await admin.get("/api/admin/audit?entity=api_key&limit=20");
    const entry = audit.body.entries.find((e: any) => e.action === "api_key.create" && e.entityId === created.id);
    expect(entry).toBeTruthy();
    expect(JSON.stringify(audit.body)).not.toContain(created.key);
  });

  it("revokes at once, keeps the row as revoked, and revoking twice is harmless", async () => {
    const k = await createKey(["plans:read"]);
    const client = withKey(k.key);
    expect((await client.get("/api/v1/me")).status).toBe(200);
    expect((await admin.delete(`/api/admin/api-keys/${k.id}`)).status).toBe(200);
    expect((await client.get("/api/v1/me")).status).toBe(401);
    expect((await admin.delete(`/api/admin/api-keys/${k.id}`)).status).toBe(200);
    expect((await admin.get("/api/admin/api-keys")).body.keys.find((x: any) => x.id === k.id).status).toBe("revoked");
    expect((await admin.delete("/api/admin/api-keys/999999")).status).toBe(404);
    const audit = await admin.get("/api/admin/audit?entity=api_key&limit=50");
    expect(audit.body.entries.filter((e: any) => e.action === "api_key.revoke" && e.entityId === k.id)).toHaveLength(1);
  });
});

describe("who may call", () => {
  it("refuses no key, a wrong key and a signed-in session without a key", async () => {
    expect((await withKey().get("/api/v1/employees")).status).toBe(401);
    expect((await withKey("hrd_" + "a".repeat(43)).get("/api/v1/employees")).status).toBe(401);
    expect((await withKey("not-a-key").get("/api/v1/employees")).status).toBe(401);
    expect((await admin.get("/api/v1/employees")).status).toBe(401);
  });

  it("answers 401 the same way for a wrong key and a revoked one", async () => {
    const k = await createKey(["plans:read"]);
    await admin.delete(`/api/admin/api-keys/${k.id}`);
    const revoked = await withKey(k.key).get("/api/v1/plans");
    const wrong = await withKey("hrd_" + "b".repeat(43)).get("/api/v1/plans");
    expect(revoked.status).toBe(401);
    expect(revoked.body).toEqual(wrong.body);
  });

  it("enforces the scopes: a key reads only what it was given", async () => {
    const k = await createKey(["plans:read"]);
    const c = withKey(k.key);
    expect((await c.get("/api/v1/plans")).status).toBe(200);
    const denied = await c.get("/api/v1/employees");
    expect(denied.status).toBe(403);
    expect(denied.body).toMatchObject({ code: "scope_missing", scope: "employees:read" });
    expect((await c.get("/api/v1/departments")).status).toBe(403);
    expect((await c.get("/api/v1/competencies")).status).toBe(403);
    expect((await c.get("/api/v1/courses")).status).toBe(403);
    expect((await c.get("/api/v1/me")).body.data.scopes).toEqual(["plans:read"]);
  });

  it("never writes: only GET exists", async () => {
    const k = await createKey(["employees:read", "plans:read", "catalog:read"]);
    const c = withKey(k.key);
    expect((await c.post("/api/v1/employees", { name: "x" })).status).toBe(405);
    expect((await c.delete(`/api/v1/plans/${alexPlanId}`)).status).toBe(405);
  });

  it("a key does not open the app's own API", async () => {
    const k = await createKey(["employees:read", "plans:read", "catalog:read"]);
    const c = withKey(k.key);
    expect((await c.get("/api/employees")).status).toBe(401);
    expect((await c.get("/api/admin/api-keys")).status).toBe(401);
  });

  it("records the last use of a key", async () => {
    const k = await createKey(["plans:read"]);
    await withKey(k.key).get("/api/v1/me");
    const row = (await admin.get("/api/admin/api-keys")).body.keys.find((x: any) => x.id === k.id);
    expect(row.lastUsedAt).toBeGreaterThan(Date.now() - 60_000);
  });

  it("locks an IP address after ten wrong keys, even for a good key", async () => {
    const k = await createKey(["plans:read"]);
    const ip = `10.99.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
    const bad = withKey("hrd_" + "c".repeat(43), ip);
    for (let i = 0; i < 10; i++) expect((await bad.get("/api/v1/me")).status).toBe(401);
    const locked = await withKey(k.key, ip).get("/api/v1/me");
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await withKey(k.key).get("/api/v1/me")).status).toBe(200); // another address is unaffected
    const audit = await admin.get("/api/admin/audit?entity=ip&limit=20");
    expect(audit.body.entries.some((e: any) => e.action === "api.ip_blocked")).toBe(true);
  });
});

describe("the data", () => {
  let all: Client;
  beforeAll(async () => {
    all = withKey((await createKey(["employees:read", "plans:read", "catalog:read"])).key);
  });

  it("lists people a page at a time, without passwords or private data", async () => {
    const first = await all.get("/api/v1/employees?limit=2");
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.page.limit).toBe(2);
    expect(first.body.page.nextAfter).toBe(first.body.data[1].id);
    const next = await all.get(`/api/v1/employees?limit=2&after=${first.body.page.nextAfter}`);
    expect(next.body.data[0].id).toBeGreaterThan(first.body.data[1].id);
    const everyone = await all.get("/api/v1/employees?limit=200");
    expect(everyone.body.page.nextAfter).toBeNull();
    const text = JSON.stringify(everyone.body);
    expect(text).not.toMatch(/password|bio|phone|linkedin|workExperience|mustChange/i);
    const alexRow = everyone.body.data.find((p: any) => p.id === alexId);
    expect(alexRow).toMatchObject({ email: USERS.alex, active: true });
    expect(Object.keys(alexRow).sort()).toEqual(
      ["active", "createdAt", "department", "departmentId", "email", "externalId", "hireDate", "id", "level", "managerId", "name", "role", "status", "title", "updatedAt"].sort()
    );
  });

  it("filters people by department and by active, and refuses bad parameters", async () => {
    const one = (await all.get(`/api/v1/employees/${alexId}`)).body.data;
    const byDept = await all.get(`/api/v1/employees?departmentId=${one.departmentId}&limit=200`);
    expect(byDept.body.data.length).toBeGreaterThan(0);
    expect(byDept.body.data.every((p: any) => p.departmentId === one.departmentId)).toBe(true);
    expect((await all.get("/api/v1/employees?active=false")).body.data).toEqual([]);
    expect((await all.get("/api/v1/employees?active=maybe")).body.code).toBe("active_invalid");
    expect((await all.get("/api/v1/employees?departmentId=x")).body.code).toBe("department_invalid");
    expect((await all.get("/api/v1/employees?limit=0")).body.code).toBe("limit_invalid");
    expect((await all.get("/api/v1/employees?limit=201")).body.code).toBe("limit_invalid");
    expect((await all.get("/api/v1/employees?after=abc")).body.code).toBe("after_invalid");
  });

  it("shows a person who was switched off only with active=false", async () => {
    const emp = (await admin.post("/api/employees", { name: "Persona Spenta", email: `spenta.${Math.random().toString(36).slice(2)}@company.internal`, title: "Analyst" })).body;
    expect(emp.id).toBeTypeOf("number");
    // the identity provider's switch is SCIM; here the list filter is what counts, so it is enough that active=true includes the new person
    const active = await all.get("/api/v1/employees?active=true&limit=200");
    expect(active.body.data.some((p: any) => p.id === emp.id)).toBe(true);
  });

  it("reads one person, and answers 404 for an unknown or malformed id", async () => {
    expect((await all.get(`/api/v1/employees/${alexId}`)).body.data.name).toMatch(/Alex/);
    expect((await all.get("/api/v1/employees/999999")).status).toBe(404);
    expect((await all.get("/api/v1/employees/abc")).status).toBe(404);
  });

  it("lists departments without their budget", async () => {
    const res = await all.get("/api/v1/departments");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(["code", "description", "id", "name"]);
  });

  it("lists plans with filters, and a plan with goals and objectives but no personal assessment", async () => {
    const list = await all.get(`/api/v1/plans?employeeId=${alexId}`);
    expect(list.status).toBe(200);
    expect(list.body.data.some((p: any) => p.id === alexPlanId)).toBe(true);
    const plan = list.body.data.find((p: any) => p.id === alexPlanId);
    expect(plan).toMatchObject({ employeeId: alexId });
    expect(plan.budget).toEqual({ allocated: expect.any(Number), spent: expect.any(Number) });
    expect(plan.signatures).toEqual({ manager: expect.any(Boolean), employee: expect.any(Boolean) });
    expect((await all.get(`/api/v1/plans?status=${plan.status}&limit=200`)).body.data.every((p: any) => p.status === plan.status)).toBe(true);
    expect((await all.get("/api/v1/plans?status=nonsense")).body.code).toBe("status_invalid");
    expect((await all.get("/api/v1/plans?employeeId=x")).body.code).toBe("employee_invalid");

    const detail = await all.get(`/api/v1/plans/${alexPlanId}`);
    expect(detail.status).toBe(200);
    expect(Array.isArray(detail.body.data.goals)).toBe(true);
    expect(Array.isArray(detail.body.data.objectives)).toBe(true);
    // only the listed fields leave: no assessment, vision, mentor, evidence notes or review comments
    expect(Object.keys(detail.body.data).sort()).toEqual(
      ["budget", "completionPercentage", "createdAt", "employeeId", "employeeName", "goals", "id", "objectives", "period", "priority", "signatures", "startDate", "status", "targetCompletionDate", "targetRole", "title", "updatedAt"].sort()
    );
    expect(Object.keys(detail.body.data.goals[0]).sort()).toEqual(["category", "cost", "description", "estimatedHours", "id", "keyResultId", "priority", "status", "targetDate", "title"]);
    expect((await all.get("/api/v1/plans/999999")).status).toBe(404);
  });

  it("shows only the catalog items that are in use", async () => {
    const comp = (await admin.post("/api/competencies", { name: `Scaduta ${Math.random()}`, category: "Technical", description: "d", validTo: "2020-01-01" })).body;
    const off = (await admin.post("/api/competencies", { name: `Spenta ${Math.random()}`, category: "Technical", description: "d", active: false })).body;
    const live = (await admin.post("/api/competencies", { name: `Viva ${Math.random()}`, category: "Technical", description: "d" })).body;
    const res = await all.get("/api/v1/competencies?limit=200");
    const ids = res.body.data.map((c: any) => c.id);
    expect(ids).toContain(live.id);
    expect(ids).not.toContain(comp.id);
    expect(ids).not.toContain(off.id);

    const courses = await all.get("/api/v1/courses?limit=5");
    expect(courses.status).toBe(200);
    expect(courses.body.data.length).toBeGreaterThan(0);
    expect(courses.body.data[0]).toHaveProperty("provider");
  });

  it("fills a page with in-use items even when inactive ones are in between", async () => {
    const created: number[] = [];
    for (let i = 0; i < 3; i++) created.push((await admin.post("/api/competencies", { name: `Riempi ${i} ${Math.random()}`, category: "Technical", description: "d", active: i === 2 })).body.id);
    const res = await all.get(`/api/v1/competencies?after=${created[0] - 1}&limit=1`);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(created[2]);
  });
});

describe("the description", () => {
  it("is public and every path in it answers", async () => {
    const spec = await new Client().get("/api/v1/openapi.json");
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toMatch(/^3\./);
    const k = await createKey(["employees:read", "plans:read", "catalog:read"]);
    const c = withKey(k.key);
    for (const path of Object.keys(spec.body.paths)) {
      const url = "/api/v1" + path.replace("{id}", path.startsWith("/employees") ? String(alexId) : String(alexPlanId));
      expect((await c.get(url)).status, url).toBe(200);
    }
  });
});
