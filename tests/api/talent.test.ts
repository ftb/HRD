import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";
import { pdfBytes } from "../fixtures/documents";

/** 9-box, retention risk, talent pools and succession plans: who sees what, and the two switches. */

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client, priya: Client;
let alexId: number, priyaId: number, davidId: number, sarahId: number;

const setFeatures = (pools: boolean, succession: boolean) =>
  admin.patch("/api/admin/settings", {
    updates: [
      { key: "feature_talent_pools", value: String(pools) },
      { key: "feature_succession", value: String(succession) },
    ],
  });

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex, priya] = await Promise.all(
    [USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya].map(loginAs)
  );
  alexId = await employeeIdByEmail(admin, USERS.alex);
  priyaId = await employeeIdByEmail(admin, USERS.priya);
  davidId = await employeeIdByEmail(admin, USERS.david);
  sarahId = await employeeIdByEmail(admin, USERS.sarah);
  await setFeatures(false, false);
});

describe("talent ratings of a person", () => {
  it("are set and read by HR and administrators", async () => {
    const res = await hr.put(`/api/employees/${davidId}/talent`, { performance: 3, potential: 2, flightRisk: "1", lossImpact: 1, notes: "  solid  " });
    expect(res.status).toBe(200);
    expect(res.body.person).toMatchObject({ id: davidId, box: "23", risk: "low", ratings: { performance: 3, potential: 2, notes: "solid" } });
    const read = await admin.get(`/api/employees/${davidId}/talent`);
    expect(read.body.person.box).toBe("23");
  });

  it("can be partial: risk without the 9-box, and the 9-box without risk", async () => {
    await hr.put(`/api/employees/${davidId}/talent`, { flightRisk: 3, lossImpact: 3 });
    let person = (await hr.get(`/api/employees/${davidId}/talent`)).body.person;
    expect(person).toMatchObject({ box: null, risk: "high" });
    await hr.put(`/api/employees/${davidId}/talent`, { performance: 2, potential: 2 });
    person = (await hr.get(`/api/employees/${davidId}/talent`)).body.person;
    expect(person).toMatchObject({ box: "22", risk: null });
  });

  it("refuse values outside 1-3, empty requests and long notes", async () => {
    for (const body of [{ potential: 4 }, { performance: "alto" }, { flightRisk: 0 }, {}, { notes: "x".repeat(2001) }]) {
      expect((await hr.put(`/api/employees/${davidId}/talent`, body)).status).toBe(400);
    }
  });

  it("are removed, and removing twice is a 404", async () => {
    expect((await hr.delete(`/api/employees/${davidId}/talent`)).status).toBe(200);
    expect((await hr.delete(`/api/employees/${davidId}/talent`)).status).toBe(404);
    expect((await hr.get(`/api/employees/${davidId}/talent`)).body.person.ratings).toBeNull();
  });

  it("are set by the manager for their own direct reports only", async () => {
    expect((await sarah.put(`/api/employees/${alexId}/talent`, { performance: 2, potential: 3 })).status).toBe(200);
    expect((await sarah.put(`/api/employees/${priyaId}/talent`, { performance: 2, potential: 3 })).status).toBe(403);
    expect((await sarah.get(`/api/employees/${priyaId}/talent`)).status).toBe(403);
    expect((await sarah.delete(`/api/employees/${priyaId}/talent`)).status).toBe(403);
  });

  it("are never open to the person themselves or to other employees", async () => {
    for (const client of [alex, priya]) {
      expect((await client.get(`/api/employees/${alexId}/talent`)).status).toBe(403);
      expect((await client.put(`/api/employees/${alexId}/talent`, { potential: 3 })).status).toBe(403);
    }
    expect((await alex.get("/api/talent")).status).toBe(403);
    const anonymous = new Client();
    expect((await anonymous.get(`/api/employees/${alexId}/talent`)).status).toBe(401);
    expect((await anonymous.get("/api/talent")).status).toBe(401);
  });

  it("answer 404 for an unknown person and 400 for a bad id", async () => {
    expect((await hr.get("/api/employees/999999/talent")).status).toBe(404);
    expect((await hr.get("/api/employees/abc/talent")).status).toBe(400);
  });

  it("show whether the potential assessment file is attached, so it can be used while rating", async () => {
    expect((await hr.get(`/api/employees/${alexId}/talent`)).body.person.hasPotentialFile).toBe(false);
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(pdfBytes())], { type: "application/pdf" }), "potenziale.pdf");
    expect((await alex.upload(`/api/employees/${alexId}/potential-assessment`, form)).status).toBe(200);
    expect((await hr.get(`/api/employees/${alexId}/talent`)).body.person.hasPotentialFile).toBe(true);
    expect((await sarah.get("/api/talent")).body.people.find((p: { id: number }) => p.id === alexId).hasPotentialFile).toBe(true);
  });

  it("are traced in the audit log", async () => {
    await hr.put(`/api/employees/${davidId}/talent`, { potential: 1 });
    const log = await admin.get("/api/admin/audit?limit=50");
    const actions = (log.body.entries ?? log.body.logs ?? log.body ?? []).map((e: { action: string }) => e.action);
    expect(actions).toContain("talent.rate");
  });
});

describe("overview of the people", () => {
  it("shows HR and administrators everybody, with the ratings", async () => {
    const res = await hr.get("/api/talent");
    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("all");
    expect(res.body.people.length).toBeGreaterThan(5);
    expect(res.body.people.find((p: { id: number }) => p.id === alexId)).toMatchObject({ box: "32" });
  });

  it("shows a manager only the direct reports, and does not tell them about the optional parts", async () => {
    await setFeatures(true, true);
    const res = await sarah.get("/api/talent");
    expect(res.body.scope).toBe("team");
    const ids = res.body.people.map((p: { id: number }) => p.id);
    expect(ids).toContain(alexId);
    expect(ids).not.toContain(priyaId);
    expect(ids).not.toContain(sarahId);
    expect(res.body.features).toEqual({ pools: false, succession: false });
    expect((await hr.get("/api/talent")).body.features).toEqual({ pools: true, succession: true });
    await setFeatures(false, false);
  });
});

describe("the switches", () => {
  it("are off by default and hide pools and succession (404 feature_disabled)", async () => {
    await setFeatures(false, false);
    for (const path of ["/api/talent/pools", "/api/talent/roles"]) {
      const res = await hr.get(path);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("feature_disabled");
    }
    expect((await hr.post("/api/talent/pools", { name: "Nope" })).status).toBe(404);
    expect((await hr.post("/api/talent/roles", { title: "Nope" })).status).toBe(404);
  });

  it("accept only true or false", async () => {
    expect((await admin.patch("/api/admin/settings", { key: "feature_talent_pools", value: "yes" })).status).toBe(400);
    expect((await admin.patch("/api/admin/settings", { key: "feature_succession", value: "1" })).status).toBe(400);
  });

  it("are changed by HR and administrators only, and are listed in the settings", async () => {
    expect((await sarah.patch("/api/admin/settings", { key: "feature_talent_pools", value: "true" })).status).toBe(403);
    const settings = (await hr.get("/api/admin/settings")).body.settingsMap;
    expect(settings.feature_talent_pools).toBe("false");
    expect(settings.feature_succession).toBe("false");
  });

  it("keep the data when switched off and on again", async () => {
    await setFeatures(true, false);
    const created = await hr.post("/api/talent/pools", { name: "Persistente" });
    expect(created.status).toBe(201);
    await setFeatures(false, false);
    expect((await hr.get("/api/talent/pools")).status).toBe(404);
    await setFeatures(true, false);
    expect((await hr.get("/api/talent/pools")).body.pools.map((p: { name: string }) => p.name)).toContain("Persistente");
    await hr.delete(`/api/talent/pools/${created.body.pool.id}`);
    await setFeatures(false, false);
  });
});

describe("talent pools", () => {
  let poolId: number;
  beforeAll(() => setFeatures(true, false));

  it("are for HR and administrators only", async () => {
    for (const client of [sarah, alex]) {
      expect((await client.get("/api/talent/pools")).status).toBe(403);
      expect((await client.post("/api/talent/pools", { name: "X" })).status).toBe(403);
    }
    expect((await new Client().get("/api/talent/pools")).status).toBe(401);
  });

  it("are created with a name that is unique", async () => {
    const res = await hr.post("/api/talent/pools", { name: " Giovani talenti ", description: "Under 30" });
    expect(res.status).toBe(201);
    poolId = res.body.pool.id;
    expect(res.body.pool).toMatchObject({ name: "Giovani talenti", description: "Under 30", members: [] });
    const again = await admin.post("/api/talent/pools", { name: "Giovani talenti" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("name_taken");
    expect((await hr.post("/api/talent/pools", { name: "  " })).status).toBe(400);
  });

  it("get members, shown with their 9-box position and risk; adding twice changes nothing", async () => {
    await hr.put(`/api/employees/${priyaId}/talent`, { performance: 3, potential: 3, flightRisk: 3, lossImpact: 3 });
    expect((await hr.post(`/api/talent/pools/${poolId}/members`, { employeeId: priyaId })).status).toBe(201);
    expect((await hr.post(`/api/talent/pools/${poolId}/members`, { employeeId: priyaId })).status).toBe(201);
    expect((await hr.post(`/api/talent/pools/${poolId}/members`, { employeeId: alexId })).status).toBe(201);
    const pool = (await hr.get("/api/talent/pools")).body.pools.find((p: { id: number }) => p.id === poolId);
    expect(pool.members).toHaveLength(2);
    expect(pool.members.find((m: { id: number }) => m.id === priyaId)).toMatchObject({ box: "33", risk: "high" });
  });

  it("refuse an unknown person and a bad request", async () => {
    expect((await hr.post(`/api/talent/pools/${poolId}/members`, { employeeId: 999999 })).status).toBe(404);
    expect((await hr.post(`/api/talent/pools/${poolId}/members`, {})).status).toBe(400);
    expect((await hr.post("/api/talent/pools/999999/members", { employeeId: alexId })).status).toBe(404);
  });

  it("lose a member, are renamed and deleted", async () => {
    expect((await hr.delete(`/api/talent/pools/${poolId}/members?employeeId=${alexId}`)).status).toBe(200);
    expect((await hr.delete(`/api/talent/pools/${poolId}/members?employeeId=${alexId}`)).status).toBe(404);
    expect((await hr.patch(`/api/talent/pools/${poolId}`, { name: "Alto potenziale" })).body.pool.name).toBe("Alto potenziale");
    expect((await hr.patch(`/api/talent/pools/${poolId}`, {})).status).toBe(400);
    expect((await hr.delete(`/api/talent/pools/${poolId}`)).status).toBe(200);
    expect((await hr.delete(`/api/talent/pools/${poolId}`)).status).toBe(404);
  });
});

describe("succession plans", () => {
  let roleId: number;
  beforeAll(() => setFeatures(false, true));

  it("are for HR and administrators only", async () => {
    for (const client of [sarah, alex]) {
      expect((await client.get("/api/talent/roles")).status).toBe(403);
      expect((await client.post("/api/talent/roles", { title: "X" })).status).toBe(403);
    }
  });

  it("start with a key role, a holder and no successor", async () => {
    await hr.put(`/api/employees/${sarahId}/talent`, { flightRisk: 3, lossImpact: 3 });
    const res = await hr.post("/api/talent/roles", { title: "Head of Engineering", incumbentId: sarahId, description: "Guida il reparto" });
    expect(res.status).toBe(201);
    roleId = res.body.role.id;
    expect(res.body.role).toMatchObject({ title: "Head of Engineering", coverage: "none", incumbentAtRisk: true, successors: [] });
    expect(res.body.role.incumbent.id).toBe(sarahId);
    expect((await hr.post("/api/talent/roles", { title: "" })).status).toBe(400);
    expect((await hr.post("/api/talent/roles", { title: "X", incumbentId: 999999 })).status).toBe(400);
    expect((await hr.post("/api/talent/roles", { title: "X", departmentId: 999999 })).status).toBe(400);
  });

  it("are covered only when somebody is ready now; successors are listed best prepared first", async () => {
    let res = await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: alexId, readiness: "3_plus_years" });
    expect(res.body.role.coverage).toBe("partial");
    res = await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: priyaId, readiness: "ready_now", notes: "Pronta" });
    expect(res.body.role.coverage).toBe("covered");
    expect(res.body.role.successors.map((s: { person: { id: number } }) => s.person.id)).toEqual([priyaId, alexId]);
    // the same person again updates the readiness instead of duplicating
    res = await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: alexId, readiness: "1_2_years" });
    expect(res.body.role.successors).toHaveLength(2);
    expect(res.body.role.successors[1].readiness).toBe("1_2_years");
  });

  it("refuse the holder as successor, a bad readiness and an unknown person", async () => {
    expect((await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: sarahId, readiness: "ready_now" })).body.code).toBe("incumbent");
    expect((await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: alexId, readiness: "soon" })).status).toBe(400);
    expect((await hr.post(`/api/talent/roles/${roleId}/successors`, { employeeId: 999999, readiness: "ready_now" })).status).toBe(404);
  });

  it("are listed, changed, lose a successor and are deleted with their successors", async () => {
    const list = (await hr.get("/api/talent/roles")).body.roles;
    expect(list.find((r: { id: number }) => r.id === roleId).successors).toHaveLength(2);
    expect((await hr.patch(`/api/talent/roles/${roleId}`, { title: "Director of Engineering", incumbentId: null })).body.role).toMatchObject({
      title: "Director of Engineering",
      incumbent: null,
      incumbentAtRisk: false,
    });
    expect((await hr.delete(`/api/talent/roles/${roleId}/successors?employeeId=${alexId}`)).body.role.successors).toHaveLength(1);
    expect((await hr.delete(`/api/talent/roles/${roleId}/successors?employeeId=${alexId}`)).status).toBe(404);
    expect((await hr.delete(`/api/talent/roles/${roleId}`)).status).toBe(200);
    expect((await hr.get("/api/talent/roles")).body.roles.some((r: { id: number }) => r.id === roleId)).toBe(false);
  });

  it("are gone from the screen when the switch is turned off", async () => {
    await setFeatures(false, false);
    expect((await hr.get("/api/talent/roles")).status).toBe(404);
  });
});
