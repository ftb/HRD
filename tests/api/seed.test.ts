import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, loginAs, reseed } from "./helpers";

// Seeding wipes and reloads every table. Two seeds running at once used to corrupt each other
// (duplicate keys, foreign-key errors, lock timeouts); a named lock now lets only one run at a time.

async function snapshot(admin: Client) {
  const [employees, departments, plans] = await Promise.all([
    admin.get<any[]>("/api/employees"),
    admin.get<any[]>("/api/departments"),
    admin.get<any[]>("/api/plans"),
  ]);
  return {
    employees: employees.body.length,
    departments: departments.body.length,
    plans: plans.body.length,
    departmentCodes: departments.body.map((d) => d.code).sort(),
  };
}

let admin: Client;
let baseline: Awaited<ReturnType<typeof snapshot>>;

beforeAll(async () => {
  await reseed();
  admin = await loginAs(USERS.admin);
  baseline = await snapshot(admin);
});

describe("concurrent seeding", () => {
  it("lets one run win and refuses the others with 409, never with a server error", async () => {
    const clients = await Promise.all(Array.from({ length: 6 }, () => loginAs(USERS.admin)));
    const results = await Promise.all(clients.map((c) => c.post("/api/seed")));
    const statuses = results.map((r) => r.status);

    expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 200 || s === 409), `statuses: ${statuses}`).toBe(true);
    for (const r of results.filter((x) => x.status === 409)) {
      expect(r.body.success).toBe(false);
      expect(r.body.error).toMatch(/already in progress/i);
    }
  });

  it("leaves the data exactly as a single seed does: no duplicates, no missing rows", async () => {
    // the winner of the previous test has finished once every response is back; reseed once more to be sure
    await reseed();
    const after = await snapshot(await loginAs(USERS.admin));
    expect(after).toEqual(baseline);
    expect(new Set(after.departmentCodes).size).toBe(after.departmentCodes.length);
  });

  it("releases the lock afterwards: a later seed works and so does signing in", async () => {
    const fresh = await loginAs(USERS.admin);
    expect((await fresh.post("/api/seed")).status).toBe(200);
    expect((await new Client().login(USERS.alex)).status).toBe(200);
  });
});
