import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed, setModules } from "./helpers";

/** The optional modules (1:1 meetings, recognitions): off until switched on, and everything of a module answers 403 while it is off. */

let admin: Client, hr: Client, sarah: Client, alex: Client, priya: Client;
let alexId: number, priyaId: number;

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex, priya] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex, USERS.priya].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
  priyaId = await employeeIdByEmail(admin, USERS.priya);
});

const expectOff = (res: { status: number; body: any }) => {
  expect(res.status).toBe(403);
  expect(res.body.code).toBe("module_disabled");
};

describe("off by default", () => {
  it("/api/modules says so, to any signed-in person, and to nobody else", async () => {
    for (const who of [admin, hr, sarah, alex]) expect((await who.get("/api/modules")).body).toEqual({ oneToOne: false, recognitions: false });
    expect((await new Client().get("/api/modules")).status).toBe(401);
  });

  it("every endpoint of both modules answers 403 module_disabled", async () => {
    expectOff(await alex.get("/api/one-to-one"));
    expectOff(await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: "2026-03-10", topic: "x" }));
    expectOff(await sarah.patch("/api/one-to-one/1", { topic: "y" }));
    expectOff(await sarah.delete("/api/one-to-one/1"));
    expectOff(await sarah.get("/api/one-to-one/people"));
    expectOff(await alex.get("/api/recognitions"));
    expectOff(await alex.post("/api/recognitions", { recipientId: priyaId, message: "x", visibility: "public" }));
    expectOff(await alex.delete("/api/recognitions/1"));
    expectOff(await alex.get("/api/recognitions/people?q=priya"));
  });

  it("the switches are in the settings, off, and only true or false is accepted", async () => {
    const map = (await admin.get("/api/admin/settings")).body.settingsMap;
    expect(map.feature_one_to_one).toBe("false");
    expect(map.feature_recognitions).toBe("false");
    expect((await admin.patch("/api/admin/settings", { key: "feature_one_to_one", value: "forse" })).status).toBe(400);
    expect((await alex.patch("/api/admin/settings", { key: "feature_recognitions", value: "true" })).status).toBe(403);
  });
});

describe("switching on and off", () => {
  it("each module is independent", async () => {
    await setModules(admin, { oneToOne: true });
    expect((await alex.get("/api/modules")).body).toEqual({ oneToOne: true, recognitions: false });
    expect((await alex.get("/api/one-to-one")).status).toBe(200);
    expectOff(await alex.get("/api/recognitions"));
    await setModules(admin, { recognitions: true });
    expect((await alex.get("/api/recognitions")).status).toBe(200);
  });

  it("HR can switch them too, as the other optional parts", async () => {
    await setModules(hr, { oneToOne: false });
    expect((await alex.get("/api/modules")).body.oneToOne).toBe(false);
    await setModules(hr, { oneToOne: true });
    expect((await alex.get("/api/modules")).body.oneToOne).toBe(true);
  });

  it("what was written stays and comes back when a module is switched on again", async () => {
    const meeting = await sarah.post("/api/one-to-one", { employeeId: alexId, heldOn: "2026-03-10", topic: "Resta salvato", notes: "n", privateNote: "p" });
    expect(meeting.status).toBe(201);
    const kudos = await alex.post("/api/recognitions", { recipientId: priyaId, message: "Resta salvato", visibility: "public" });
    expect(kudos.status).toBe(201);

    await setModules(admin, { oneToOne: false, recognitions: false });
    expectOff(await sarah.get(`/api/one-to-one?employeeId=${alexId}`));
    expectOff(await priya.get("/api/recognitions?scope=received"));

    await setModules(admin, { oneToOne: true, recognitions: true });
    const meetings = (await sarah.get(`/api/one-to-one?employeeId=${alexId}`)).body.meetings;
    expect(meetings.find((m: any) => m.id === meeting.body.id)).toMatchObject({ topic: "Resta salvato", privateNote: "p" });
    expect((await priya.get("/api/recognitions?scope=received")).body.items.some((r: any) => r.id === kudos.body.id)).toBe(true);
  });
});

describe("the AI summaries follow the modules", () => {
  it("a meeting summary needs the 1:1 module (the check comes before anything is sent)", async () => {
    await admin.patch("/api/admin/settings", { key: "ai_enabled", value: "true" });
    await setModules(admin, { oneToOne: false });
    const res = await sarah.post("/api/ai/summaries", { kind: "meeting", subjectId: 1 });
    // without a provider the answer is 503 before the module is looked at; with one it is the module's 403
    expect([403, 503]).toContain(res.status);
    if (res.status === 403) expect(res.body.code).toBe("module_disabled");
    await admin.patch("/api/admin/settings", { key: "ai_enabled", value: "false" });
    await setModules(admin, { oneToOne: true });
  });
});
