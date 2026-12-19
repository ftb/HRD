import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, setModules } from "./helpers";

/** Recognitions: the giver chooses the company board or a restricted audience; who sees, deletes and how often one can give. */

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client, priya: Client, david: Client;
let alexId: number, priyaId: number, davidId: number;

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex, priya, david] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya, USERS.david].map(loginAs));
  await setModules(admin, { recognitions: true });
  alexId = await employeeIdByEmail(admin, USERS.alex);
  priyaId = await employeeIdByEmail(admin, USERS.priya);
  davidId = await employeeIdByEmail(admin, USERS.david);
});

const give = (who: Client, to: number, visibility: string, message = "Grazie per l'aiuto", extra: Record<string, unknown> = {}) =>
  who.post("/api/recognitions", { recipientId: to, message, visibility, ...extra });
const ids = async (who: Client, query: string) => (await who.get(`/api/recognitions?${query}`)).body.items.map((r: any) => r.id);

describe("public and restricted", () => {
  it("a public one is on the board for everyone; a restricted one only for those with a part in it", async () => {
    const pub = (await give(alex, priyaId, "public", "Pubblico", { value: "teamwork" })).body.id;
    const res = (await give(alex, priyaId, "restricted", "Riservato")).body.id;
    expect(pub).toBeGreaterThan(0);

    for (const who of [alex, priya, david, sarah, marcus, hr, admin]) expect(await ids(who, "scope=board")).toContain(pub);
    for (const who of [alex, priya, david, sarah, marcus, hr, admin]) expect(await ids(who, "scope=board")).not.toContain(res);

    // priya's page: the recipient, the giver, her manager, HR and the administrator see both; others only the public one
    for (const who of [priya, alex, marcus, hr, admin]) {
      const seen = await ids(who, `scope=person&employeeId=${priyaId}`);
      expect(seen).toContain(pub);
      expect(seen).toContain(res);
    }
    for (const who of [david, sarah]) {
      const seen = await ids(who, `scope=person&employeeId=${priyaId}`);
      expect(seen).toContain(pub);
      expect(seen).not.toContain(res);
    }
    expect(await ids(priya, "scope=received")).toContain(res);
    expect(await ids(alex, "scope=given")).toContain(res);
    expect(await ids(david, "scope=received")).not.toContain(res);
  });

  it("shows the names, the value and the message", async () => {
    const item = (await alex.get("/api/recognitions?scope=given")).body.items.find((r: any) => r.message === "Pubblico");
    expect(item).toMatchObject({ recipientName: expect.any(String), giverName: expect.any(String), value: "teamwork", visibility: "public", canDelete: true });
  });
});

describe("checks", () => {
  it("the visibility must be chosen; no self, no unknown person, a message, a known value", async () => {
    expect((await alex.post("/api/recognitions", { recipientId: priyaId, message: "x" })).status).toBe(400);
    expect((await give(alex, alexId, "public")).body.code).toBe("self_recognition");
    expect((await give(alex, 999999, "public")).status).toBe(400);
    expect((await give(alex, priyaId, "public", "  ")).status).toBe(400);
    expect((await give(alex, priyaId, "public", "x".repeat(1001))).status).toBe(400);
    expect((await give(alex, priyaId, "public", "ok", { value: "boh" })).status).toBe(400);
    expect((await give(alex, priyaId, "tutti")).status).toBe(400);
    expect((await alex.get("/api/recognitions?scope=altro")).status).toBe(400);
    expect((await alex.get("/api/recognitions?scope=person&employeeId=999999")).status).toBe(404);
  });

  it("limits what one person gives in a day", async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await give(david, alexId, "public", `Grazie ${i}`)).status;
    expect(last).toBe(429);
  });
});

describe("deleting and paging", () => {
  it("the giver, HR and administrators delete; the recipient and others do not; a hidden one looks missing", async () => {
    const a = (await give(alex, priyaId, "public", "Da togliere A")).body.id;
    expect((await priya.delete(`/api/recognitions/${a}`)).status).toBe(403);
    expect((await alex.delete(`/api/recognitions/${a}`)).status).toBe(200);
    expect((await alex.delete(`/api/recognitions/${a}`)).status).toBe(404);

    const b = (await give(alex, priyaId, "restricted", "Da togliere B")).body.id;
    expect((await sarah.delete(`/api/recognitions/${b}`)).status).toBe(404); // not hers to see: it does not exist for her
    expect((await priya.delete(`/api/recognitions/${b}`)).status).toBe(403);
    expect((await hr.delete(`/api/recognitions/${b}`)).status).toBe(200);
  });

  it("pages with before and limit, newest first", async () => {
    const first = (await alex.get("/api/recognitions?scope=board&limit=2")).body;
    expect(first.items).toHaveLength(2);
    expect(first.items[0].id).toBeGreaterThan(first.items[1].id);
    expect(first.nextBefore).toBe(first.items[1].id);
    const next = (await alex.get(`/api/recognitions?scope=board&limit=2&before=${first.nextBefore}`)).body;
    expect(next.items.every((r: any) => r.id < first.nextBefore)).toBe(true);
  });

  it("the audit log holds no message", async () => {
    await give(alex, davidId, "public", "TestoUnicoDaNonSalvare");
    expect(JSON.stringify((await admin.get("/api/admin/audit")).body)).not.toContain("TestoUnicoDaNonSalvare");
  });
});

describe("the people list", () => {
  it("searches by name from 2 letters, never yourself, only names", async () => {
    expect((await alex.get("/api/recognitions/people?q=p")).body).toEqual([]);
    const found = (await alex.get("/api/recognitions/people?q=priya")).body;
    expect(found).toHaveLength(1);
    expect(Object.keys(found[0]).sort()).toEqual(["id", "name", "title"]);
    expect((await alex.get("/api/recognitions/people?q=alex")).body.some((p: any) => p.id === alexId)).toBe(false);
  });
});
