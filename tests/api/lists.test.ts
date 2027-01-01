import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

/**
 * The plan and staff lists are filtered, searched and paged in the database: GET /api/plans (and /api/plans/summary) and
 * GET /api/employees take `limit`/`offset`, `search` and filters, and answer the number of matches in `X-Total-Count`.
 */

let admin: Client, hr: Client, sarah: Client, alex: Client, priya: Client, manager: Client;

const total = (res: { headers: Headers }) => Number(res.headers.get("x-total-count"));
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex, priya] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex, USERS.priya].map(loginAs));
  manager = sarah;
});

describe("GET /api/plans", () => {
  it("without limit gives the whole list, with the number of plans in X-Total-Count", async () => {
    const res = await hr.get("/api/plans");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(3);
    expect(total(res)).toBe(res.body.length);
  });

  it("pages in the same order as the whole list, and the pages add up", async () => {
    const all = (await hr.get("/api/plans")).body as { id: number }[];
    const seen: number[] = [];
    for (let offset = 0; offset < all.length; offset += 3) {
      const page = await hr.get(`/api/plans?limit=3&offset=${offset}`);
      expect(page.status).toBe(200);
      expect(total(page)).toBe(all.length);
      expect(page.body.length).toBeLessThanOrEqual(3);
      seen.push(...ids(page.body));
    }
    expect(seen).toEqual(ids(all));
    // past the end: an empty page that still says how many there are
    const past = await hr.get(`/api/plans?limit=3&offset=${all.length + 10}`);
    expect(past.body).toEqual([]);
    expect(total(past)).toBe(all.length);
  });

  it("refuses a page that makes no sense", async () => {
    for (const q of ["limit=0", "limit=101", "limit=abc", "limit=2.5", "limit=2&offset=-1", "limit=2&offset=x", "departmentId=x", "employeeId=x"]) {
      const res = await hr.get(`/api/plans?${q}`);
      expect(res.status, q).toBe(400);
    }
  });

  it("filters by status, department and employee, and the total follows the filter", async () => {
    const all = (await hr.get("/api/plans")).body as { id: number; status: string; departmentId: number | null; employeeId: number }[];
    const status = all[0].status;
    const byStatus = await hr.get(`/api/plans?status=${status}&limit=2`);
    expect(total(byStatus)).toBe(all.filter((p) => p.status === status).length);
    expect(byStatus.body.every((p: { status: string }) => p.status === status)).toBe(true);
    expect(total(await hr.get("/api/plans?status=all"))).toBe(all.length);

    const dept = all.find((p) => p.departmentId !== null)!.departmentId;
    const byDept = await hr.get(`/api/plans?departmentId=${dept}`);
    expect(ids(byDept.body)).toEqual(ids(all.filter((p) => p.departmentId === dept)));

    const who = all[0].employeeId;
    expect(ids((await hr.get(`/api/plans?employeeId=${who}`)).body)).toEqual(ids(all.filter((p) => p.employeeId === who)));
  });

  it("searches title, person, role and department, ignoring case, and takes % and _ literally", async () => {
    const all = (await hr.get("/api/plans")).body as { title: string; employeeName: string; targetRole: string; departmentName: string | null }[];
    const sample = all[0];
    for (const text of [sample.title.slice(2, 12), sample.employeeName.split(" ")[0], sample.targetRole.slice(0, 6), sample.departmentName ?? sample.title]) {
      const upper = await hr.get(`/api/plans?search=${encodeURIComponent(text.toUpperCase())}`);
      const lower = await hr.get(`/api/plans?search=${encodeURIComponent(text.toLowerCase())}`);
      expect(upper.status).toBe(200);
      expect(upper.body.length, text).toBeGreaterThan(0);
      expect(ids(upper.body), text).toEqual(ids(lower.body));
      const wanted = text.toLowerCase();
      for (const p of upper.body) {
        const hay = `${p.title} ${p.employeeName} ${p.targetRole} ${p.departmentName ?? ""}`.toLowerCase();
        expect(hay).toContain(wanted);
      }
    }
    expect((await hr.get("/api/plans?search=%25")).body).toEqual([]); // a literal %
    expect((await hr.get("/api/plans?search=_")).body).toEqual([]); // a literal _
    expect(total(await hr.get("/api/plans?search=zzzz-nessuno"))).toBe(0);
    // paging and search together
    const first = await hr.get(`/api/plans?search=${encodeURIComponent(sample.employeeName.split(" ")[0])}&limit=1`);
    expect(first.body).toHaveLength(1);
    expect(total(first)).toBeGreaterThanOrEqual(1);
  });

  it("shows each role only the plans it may view, in the totals and in the pages", async () => {
    const all = (await admin.get("/api/plans")).body as { id: number; employeeId: number }[];
    const alexId = await employeeIdByEmail(admin, USERS.alex);
    const priyaId = await employeeIdByEmail(admin, USERS.priya);
    const sarahId = await employeeIdByEmail(admin, USERS.sarah);

    const mine = await alex.get("/api/plans?limit=50");
    expect(mine.body.every((p: { employeeId: number }) => p.employeeId === alexId)).toBe(true);
    expect(total(mine)).toBe(all.filter((p) => p.employeeId === alexId).length);

    // a manager: own plans and those of the direct reports (Alex), nobody else
    const team = await manager.get("/api/plans");
    const teamPeople = new Set(team.body.map((p: { employeeId: number }) => p.employeeId));
    expect([...teamPeople].every((e) => e === sarahId || e === alexId)).toBe(true);
    expect(teamPeople.has(alexId)).toBe(true);
    expect(total(team)).toBe(team.body.length);

    // asking for somebody else's plans by id is not an error and not a leak
    const other = await alex.get(`/api/plans?employeeId=${priyaId}`);
    expect(other.status).toBe(200);
    expect(other.body).toEqual([]);
    expect(total(other)).toBe(0);
    expect((await priya.get(`/api/plans?employeeId=${alexId}`)).body).toEqual([]);
  });

  it("counts the goals of the plans on the page", async () => {
    const page = (await hr.get("/api/plans?limit=5")).body as { id: number; totalGoals: number; completedGoals: number; completionPercentage: number }[];
    for (const p of page) {
      const detail = (await hr.get(`/api/plans/${p.id}`)).body;
      expect(p.totalGoals).toBe(detail.goals.length);
      expect(p.completedGoals).toBe(detail.goals.filter((g: { status: string }) => g.status === "completed").length);
      if (p.totalGoals > 0) expect(p.completionPercentage).toBe(Math.round((p.completedGoals / p.totalGoals) * 100));
    }
  });
});

describe("GET /api/plans/summary", () => {
  /** The same figures as the page used to work out in the browser from the whole list. */
  const fromList = (plans: { status: string; completionPercentage: number; budgetSpent: number }[]) => ({
    total: plans.length,
    active: plans.filter((p) => p.status === "in_progress" || p.status === "under_review").length,
    completed: plans.filter((p) => p.status === "completed").length,
    avgCompletion: plans.length ? Math.round(plans.reduce((s, p) => s + p.completionPercentage, 0) / plans.length) : 0,
    budgetSpent: plans.reduce((s, p) => s + p.budgetSpent, 0),
  });

  it("gives the totals of the list for the same filters, whatever the page", async () => {
    const all = (await hr.get("/api/plans")).body;
    expect((await hr.get("/api/plans/summary")).body).toEqual(fromList(all));
    const status = all[0].status;
    expect((await hr.get(`/api/plans/summary?status=${status}`)).body).toEqual(fromList(all.filter((p: { status: string }) => p.status === status)));
    expect((await hr.get("/api/plans/summary?search=zzzz-nessuno")).body).toEqual(fromList([]));
  });

  it("covers only the plans the caller may view", async () => {
    const mine = (await alex.get("/api/plans")).body;
    expect((await alex.get("/api/plans/summary")).body).toEqual(fromList(mine));
    const team = (await manager.get("/api/plans")).body;
    expect((await manager.get("/api/plans/summary")).body).toEqual(fromList(team));
  });

  it("needs a session and a valid filter", async () => {
    expect((await new Client().get("/api/plans/summary")).status).toBe(401);
    expect((await hr.get("/api/plans/summary?departmentId=x")).status).toBe(400);
  });
});

describe("GET /api/employees", () => {
  it("without limit gives the whole directory, ordered by name, with X-Total-Count", async () => {
    const res = await hr.get("/api/employees");
    expect(res.status).toBe(200);
    expect(total(res)).toBe(res.body.length);
    const names = res.body.map((e: { name: string }) => e.name);
    expect(names).toEqual([...names].sort((a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" })));
  });

  it("pages in the same order, and the pages add up", async () => {
    const all = (await hr.get("/api/employees")).body as { id: number }[];
    const seen: number[] = [];
    for (let offset = 0; offset < all.length; offset += 4) {
      const page = await hr.get(`/api/employees?limit=4&offset=${offset}`);
      expect(total(page)).toBe(all.length);
      seen.push(...ids(page.body));
    }
    expect(seen).toEqual(ids(all));
    for (const q of ["limit=0", "limit=101", "limit=x", "limit=2&offset=-5", "departmentId=x"]) {
      expect((await hr.get(`/api/employees?${q}`)).status, q).toBe(400);
    }
  });

  it("searches name, email, job title and department, ignoring case", async () => {
    const all = (await hr.get("/api/employees")).body as { name: string; email: string; title: string; departmentName: string | null }[];
    const sample = all.find((e) => e.departmentName)!;
    for (const text of [sample.name.split(" ")[1], sample.email.split("@")[0], sample.title.split(" ")[0], sample.departmentName!.split(" ")[0]]) {
      const res = await hr.get(`/api/employees?search=${encodeURIComponent(text.toUpperCase())}`);
      expect(res.body.length, text).toBeGreaterThan(0);
      expect(total(res)).toBe(res.body.length);
      for (const e of res.body) {
        expect(`${e.name} ${e.email} ${e.title} ${e.departmentName ?? ""}`.toLowerCase(), text).toContain(text.toLowerCase());
      }
    }
    expect((await hr.get("/api/employees?search=%25")).body).toEqual([]);
    expect(total(await hr.get("/api/employees?search=zzzz-nessuno"))).toBe(0);
  });

  it("filters by department and leaves out switched-off people on request", async () => {
    const all = (await hr.get("/api/employees")).body as { id: number; departmentId: number | null; deactivatedAt?: number | null }[];
    const dept = all.find((e) => e.departmentId !== null)!.departmentId;
    expect(ids((await hr.get(`/api/employees?departmentId=${dept}`)).body)).toEqual(ids(all.filter((e) => e.departmentId === dept)));
    expect(total(await hr.get("/api/employees?departmentId=all"))).toBe(all.length);
    expect(ids((await hr.get("/api/employees?activeOnly=1")).body)).toEqual(ids(all.filter((e) => !e.deactivatedAt)));
  });

  it("gives each person of the page their plan count and active plan", async () => {
    const page = (await hr.get("/api/employees?limit=6")).body as { id: number; plansCount: number; activePlan?: { id: number; status: string; employeeId: number } }[];
    const plans = (await hr.get("/api/plans")).body as { id: number; employeeId: number; status: string }[];
    for (const e of page) {
      const theirs = plans.filter((p) => p.employeeId === e.id);
      expect(e.plansCount).toBe(theirs.length);
      const active = theirs.filter((p) => p.status === "in_progress" || p.status === "under_review").map((p) => p.id);
      if (active.length) {
        expect(e.activePlan?.employeeId).toBe(e.id);
        expect(active).toContain(e.activePlan!.id);
      } else {
        expect(e.activePlan).toBeUndefined();
      }
      expect(e).not.toHaveProperty("password");
    }
  });

  it("is for HR, HR Development and administrators only", async () => {
    expect((await admin.get("/api/employees?limit=2")).status).toBe(200);
    expect((await manager.get("/api/employees?limit=2")).status).toBe(403);
    expect((await alex.get("/api/employees?limit=2")).status).toBe(403);
    expect((await new Client().get("/api/employees")).status).toBe(401);
  });
});
