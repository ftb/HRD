import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, planIdOfEmployee, reseed } from "./helpers";

/**
 * Active switch and validity dates of the catalog entries (blueprints, courses, competencies, target roles): an entry
 * is in use only while it is active and today is inside its dates. HR, HR Development and administrators still see the
 * others, with their status; managers and employees do not see them.
 */

let admin: Client, hr: Client, sarah: Client, alex: Client;
let alexId: number;

const PAST = "2020-01-01";
const FUTURE = "2099-01-01";

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
});

const newCompetency = async (extra: Record<string, unknown> = {}) =>
  (await admin.post("/api/competencies", { name: `Validity ${Math.random()}`, category: "Technical", description: "d", ...extra })).body;

describe("the fields", () => {
  it("a new entry is in use, with no dates", async () => {
    const c = await newCompetency();
    expect(c).toMatchObject({ active: true, validFrom: null, validTo: null, inUse: true, validityStatus: "in_use" });
  });

  it("an entry can be created inactive, scheduled or already expired", async () => {
    expect((await newCompetency({ active: false })).validityStatus).toBe("inactive");
    expect((await newCompetency({ validFrom: FUTURE })).validityStatus).toBe("scheduled");
    const expired = await newCompetency({ validFrom: "2019-01-01", validTo: PAST });
    expect(expired).toMatchObject({ validityStatus: "expired", inUse: false });
  });

  it("is changed and cleared by an update", async () => {
    const c = await newCompetency();
    const off = await admin.patch(`/api/competencies/${c.id}`, { active: false });
    expect(off.body).toMatchObject({ active: false, validityStatus: "inactive" });
    const on = await admin.patch(`/api/competencies/${c.id}`, { active: true, validTo: PAST });
    expect(on.body.validityStatus).toBe("expired");
    const cleared = await admin.patch(`/api/competencies/${c.id}`, { validTo: null });
    expect(cleared.body).toMatchObject({ validTo: null, validityStatus: "in_use" });
  });

  it("refuses wrong values and an end before the start, also against the stored start", async () => {
    const c = await newCompetency({ validFrom: "2026-06-01" });
    expect((await admin.patch(`/api/competencies/${c.id}`, { active: "yes" })).body.code).toBe("active_invalid");
    expect((await admin.patch(`/api/competencies/${c.id}`, { validFrom: "2026-02-30" })).body.code).toBe("from_invalid");
    expect((await admin.patch(`/api/competencies/${c.id}`, { validTo: "soon" })).body.code).toBe("to_invalid");
    const before = await admin.patch(`/api/competencies/${c.id}`, { validTo: "2026-05-31" });
    expect(before.status).toBe(400);
    expect(before.body.code).toBe("to_before_from");
    expect((await admin.post("/api/competencies", { name: "x", category: "c", description: "d", validFrom: "2026-06-01", validTo: "2026-01-01" })).status).toBe(400);
    // nothing was stored by the refused requests
    const list = (await admin.get("/api/competencies")).body as { id: number; validTo: string | null }[];
    expect(list.find((x) => x.id === c.id)!.validTo).toBeNull();
  });

  it("only administrators and HR Development change it (HR cannot)", async () => {
    const c = await newCompetency();
    expect((await hr.patch(`/api/competencies/${c.id}`, { active: false })).status).toBe(403);
    expect((await sarah.patch(`/api/competencies/${c.id}`, { active: false })).status).toBe(403);
    expect((await hr.post("/api/competencies", { name: "x", category: "c", description: "d", active: false })).status).toBe(403);
  });
});

describe("the other catalogs", () => {
  it("career blueprints", async () => {
    const created = await admin.post("/api/admin/blueprints", { name: "Validity BP", targetRole: "Lead", departmentName: "Engineering & Tech", active: false });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ active: false, inUse: false, validityStatus: "inactive" });
    const listed = (await hr.get("/api/admin/blueprints")).body as { id: number; inUse: boolean }[];
    expect(listed.find((b) => b.id === created.body.id)!.inUse).toBe(false);
    const back = await admin.patch(`/api/admin/blueprints/${created.body.id}`, { active: true, validTo: FUTURE });
    expect(back.body).toMatchObject({ inUse: true, validTo: FUTURE });
    expect((await admin.patch(`/api/admin/blueprints/${created.body.id}`, { validFrom: FUTURE, validTo: PAST })).body.code).toBe("to_before_from");
  });

  it("target roles", async () => {
    const created = await admin.post("/api/admin/targets", { title: "Validity TR", department: "Engineering & Tech", validTo: PAST });
    expect(created.body).toMatchObject({ inUse: false, validityStatus: "expired" });
    const off = await admin.patch(`/api/admin/targets/${created.body.id}`, { validTo: null, active: false });
    expect(off.body.validityStatus).toBe("inactive");
    const listed = (await admin.get("/api/admin/targets")).body as { id: number; validityStatus: string }[];
    expect(listed.find((t) => t.id === created.body.id)!.validityStatus).toBe("inactive");
  });

  it("courses", async () => {
    const created = await admin.post("/api/courses", { title: "Validity course", provider: "Acme", validFrom: FUTURE });
    expect(created.body).toMatchObject({ inUse: false, validityStatus: "scheduled" });
    const list = (await hr.get("/api/courses")).body as { id: number; validityStatus: string }[];
    expect(list.find((c) => c.id === created.body.id)!.validityStatus).toBe("scheduled");
    const patched = await admin.patch(`/api/courses/${created.body.id}`, { validFrom: null });
    expect(patched.status).toBe(200);
    const after = (await hr.get("/api/courses")).body as { id: number; inUse: boolean }[];
    expect(after.find((c) => c.id === created.body.id)!.inUse).toBe(true);
  });

  it("managers and employees do not get the catalogs at all", async () => {
    for (const client of [sarah, alex]) {
      expect((await client.get("/api/admin/blueprints")).status).toBe(403);
      expect((await client.get("/api/admin/targets")).status).toBe(403);
      expect((await client.get("/api/competencies")).status).toBe(403);
      expect((await client.get("/api/courses")).status).toBe(403);
    }
  });
});

describe("a competency that is not in use", () => {
  it("is shown only to administrators and HR, in the plan and in the profile", async () => {
    const c = await newCompetency();
    const planId = await planIdOfEmployee(admin, alexId);
    // while it is in use, the manager assesses it and everybody sees it
    expect((await sarah.post(`/api/employees/${alexId}/competencies`, { competencyId: c.id, currentScore: 2, targetScore: 4 })).status).toBe(201);
    const names = async (client: Client) => ((await client.get(`/api/plans/${planId}`)).body.competencies as { competencyId: number }[]).map((x) => x.competencyId);
    expect(await names(alex)).toContain(c.id);
    expect(await names(sarah)).toContain(c.id);

    await admin.patch(`/api/competencies/${c.id}`, { active: false });
    expect(await names(alex)).not.toContain(c.id);
    expect(await names(sarah)).not.toContain(c.id);
    const profile = async (client: Client) => ((await client.get(`/api/employees/${alexId}`)).body.competencies as { competencyId: number }[]).map((x) => x.competencyId);
    expect(await profile(alex)).not.toContain(c.id);
    expect(await profile(sarah)).not.toContain(c.id);

    // HR and administrators still see it, with the status
    for (const client of [hr, admin]) {
      const seen = ((await client.get(`/api/plans/${planId}`)).body.competencies as { competencyId: number; validityStatus: string; inUse: boolean }[]).find((x) => x.competencyId === c.id);
      expect(seen).toMatchObject({ validityStatus: "inactive", inUse: false });
      expect(await profile(client)).toContain(c.id);
    }

    // back in use: everybody sees it again
    await admin.patch(`/api/competencies/${c.id}`, { active: true });
    expect(await names(alex)).toContain(c.id);
  });

  it("cannot be chosen for a new assessment", async () => {
    const off = await newCompetency({ active: false });
    const refused = await sarah.post(`/api/employees/${alexId}/competencies`, { competencyId: off.id, currentScore: 3 });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("catalog_item_not_in_use");
    expect((await hr.post(`/api/employees/${alexId}/competencies`, { competencyId: off.id, currentScore: 3 })).status).toBe(409);
    expect((await hr.post(`/api/employees/${alexId}/competencies`, { competencyId: 999999, currentScore: 3 })).status).toBe(404);

    const scheduled = await newCompetency({ validFrom: FUTURE });
    expect((await sarah.post(`/api/employees/${alexId}/competencies`, { competencyId: scheduled.id, currentScore: 3 })).status).toBe(409);
    const expired = await newCompetency({ validTo: PAST });
    expect((await sarah.post(`/api/employees/${alexId}/competencies`, { competencyId: expired.id, currentScore: 3 })).status).toBe(409);
  });
});
