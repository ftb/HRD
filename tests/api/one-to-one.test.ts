import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, setModules } from "./helpers";

/** 1:1 meetings: shared notes for the person, their manager, HR, HR Development and administrators; private notes only for their author. */

let admin: Client, hr: Client, dev: Client, sarah: Client, marcus: Client, alex: Client, priya: Client;
let alexId: number, priyaId: number, devId: number;

beforeAll(async () => {
  await reseed();
  [admin, hr, dev, sarah, marcus, alex, priya] = await Promise.all([USERS.admin, USERS.hr, USERS.david, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya].map(loginAs));
  await setModules(admin, { oneToOne: true });
  alexId = await employeeIdByEmail(admin, USERS.alex);
  priyaId = await employeeIdByEmail(admin, USERS.priya);
  devId = await employeeIdByEmail(admin, USERS.david);
  await admin.patch(`/api/employees/${devId}`, { role: "hr_development" });
});

const draft = (over: Record<string, unknown> = {}) => ({ employeeId: alexId, heldOn: "2026-03-10", topic: "Prime settimane", notes: "Condivisa", nextSteps: "Rivederci", ...over });

describe("who reads and writes", () => {
  it("the manager adds a meeting; the person, HR and the administrator read it; nobody else does", async () => {
    const created = await sarah.post("/api/one-to-one", draft({ notes: "Nota condivisa A" }));
    expect(created.status).toBe(201);
    for (const who of [alex, hr, admin, sarah]) {
      const res = await who.get(`/api/one-to-one?employeeId=${alexId}`);
      expect(res.status).toBe(200);
      expect(res.body.meetings.some((m: any) => m.id === created.body.id && m.notes === "Nota condivisa A")).toBe(true);
    }
    expect((await marcus.get(`/api/one-to-one?employeeId=${alexId}`)).status).toBe(403);
    expect((await priya.get(`/api/one-to-one?employeeId=${alexId}`)).status).toBe(403);
  });

  it("the person's default is their own meetings; the person writes too", async () => {
    const res = await alex.post("/api/one-to-one", { heldOn: "2026-03-11", topic: "Mie domande" });
    expect(res.status).toBe(201);
    expect(res.body.employeeId).toBe(alexId);
    const own = await alex.get("/api/one-to-one");
    expect(own.body.person.id).toBe(alexId);
    expect(own.body.canWrite).toBe(true);
  });

  it("HR and administrators only read; the manager of another team and colleagues cannot write", async () => {
    expect((await hr.post("/api/one-to-one", draft())).status).toBe(403);
    expect((await admin.post("/api/one-to-one", draft())).status).toBe(403);
    expect((await marcus.post("/api/one-to-one", draft())).status).toBe(403);
    expect((await priya.post("/api/one-to-one", draft())).status).toBe(403);
    expect((await hr.get(`/api/one-to-one?employeeId=${alexId}`)).body.canWrite).toBe(false);
    const id = (await sarah.post("/api/one-to-one", draft())).body.id;
    expect((await hr.patch(`/api/one-to-one/${id}`, { topic: "Cambiato" })).status).toBe(403);
    expect((await marcus.patch(`/api/one-to-one/${id}`, { topic: "Cambiato" })).status).toBe(403);
  });
});

describe("private notes", () => {
  it("each participant sees only their own; HR and administrators see none", async () => {
    const id = (await sarah.post("/api/one-to-one", draft({ privateNote: "Pensiero del manager" }))).body.id;
    expect((await alex.patch(`/api/one-to-one/${id}`, { privateNote: "Pensiero della persona" })).status).toBe(200);

    const find = async (who: Client) => (await who.get(`/api/one-to-one?employeeId=${alexId}`)).body.meetings.find((m: any) => m.id === id);
    expect((await find(sarah)).privateNote).toBe("Pensiero del manager");
    expect((await find(alex)).privateNote).toBe("Pensiero della persona");
    expect((await find(hr)).privateNote).toBeNull();
    expect((await find(admin)).privateNote).toBeNull();
    // the text never leaks anywhere else in what HR receives
    expect(JSON.stringify((await hr.get(`/api/one-to-one?employeeId=${alexId}`)).body)).not.toContain("Pensiero");
  });

  it("an empty text removes it and leaves the other's; the audit log holds no text", async () => {
    const id = (await sarah.post("/api/one-to-one", draft({ privateNote: "Segreto manager" }))).body.id;
    await alex.patch(`/api/one-to-one/${id}`, { privateNote: "Segreto persona" });
    expect((await sarah.patch(`/api/one-to-one/${id}`, { privateNote: "" })).status).toBe(200);
    const find = async (who: Client) => (await who.get(`/api/one-to-one?employeeId=${alexId}`)).body.meetings.find((m: any) => m.id === id);
    expect((await find(sarah)).privateNote).toBeNull();
    expect((await find(alex)).privateNote).toBe("Segreto persona");
    const audit = JSON.stringify((await admin.get("/api/admin/audit")).body);
    expect(audit).not.toContain("Segreto");
  });
});

describe("changes, checks and deletion", () => {
  it("validates", async () => {
    expect((await sarah.post("/api/one-to-one", draft({ heldOn: "2026-13-01" }))).status).toBe(400);
    expect((await sarah.post("/api/one-to-one", draft({ topic: "" }))).status).toBe(400);
    expect((await sarah.post("/api/one-to-one", draft({ notes: "x".repeat(10001) }))).status).toBe(400);
    expect((await sarah.post("/api/one-to-one", draft({ employeeId: 999999 }))).status).toBe(404);
    const id = (await sarah.post("/api/one-to-one", draft())).body.id;
    expect((await sarah.patch(`/api/one-to-one/${id}`, {})).status).toBe(400);
    const changed = await alex.patch(`/api/one-to-one/${id}`, { topic: "Nuovo titolo", nextSteps: null });
    expect(changed.status).toBe(200);
    expect(changed.body.topic).toBe("Nuovo titolo");
    expect(changed.body.nextSteps).toBeNull();
  });

  it("newest first; only the author, HR and administrators delete", async () => {
    const a = (await sarah.post("/api/one-to-one", draft({ heldOn: "2025-01-01", topic: "Vecchio" }))).body.id;
    const b = (await sarah.post("/api/one-to-one", draft({ heldOn: "2027-01-01", topic: "Recente" }))).body.id;
    const list = (await sarah.get(`/api/one-to-one?employeeId=${alexId}`)).body.meetings.map((m: any) => m.id);
    expect(list.indexOf(b)).toBeLessThan(list.indexOf(a));
    expect((await alex.delete(`/api/one-to-one/${a}`)).status).toBe(403);
    expect((await sarah.delete(`/api/one-to-one/${a}`)).status).toBe(200);
    expect((await hr.delete(`/api/one-to-one/${b}`)).status).toBe(200);
    expect((await sarah.delete(`/api/one-to-one/${b}`)).status).toBe(404);
  });
});

describe("HR Development", () => {
  it("reads like HR: the shared notes and the people search, never the private notes, no writing", async () => {
    const id = (await sarah.post("/api/one-to-one", draft({ notes: "Visibile a tutti i ruoli privilegiati", privateNote: "Solo per Sarah" }))).body.id;
    const res = await dev.get(`/api/one-to-one?employeeId=${alexId}`);
    expect(res.status).toBe(200);
    expect(res.body.canWrite).toBe(false);
    expect(res.body.meetings.some((m: any) => m.id === id && m.notes === "Visibile a tutti i ruoli privilegiati")).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("Solo per Sarah");
    expect((await dev.post("/api/one-to-one", draft())).status).toBe(403);
    expect((await dev.patch(`/api/one-to-one/${id}`, { topic: "Cambiato" })).status).toBe(403);
    expect((await dev.get("/api/one-to-one/people?q=alex")).body.some((p: any) => p.id === alexId)).toBe(true);
    expect((await dev.delete(`/api/one-to-one/${id}`)).status).toBe(200);
  });
});

describe("the people list", () => {
  it("a manager gets their reports, HR searches anyone, an employee gets nobody", async () => {
    const reports = (await sarah.get("/api/one-to-one/people")).body;
    expect(reports.map((p: any) => p.id)).toContain(alexId);
    expect(reports.every((p: any) => p.id !== priyaId)).toBe(true);
    const found = (await hr.get("/api/one-to-one/people?q=alex")).body;
    expect(found.some((p: any) => p.id === alexId)).toBe(true);
    expect((await alex.get("/api/one-to-one/people")).body).toEqual([]);
  });
});
