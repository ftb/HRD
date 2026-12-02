import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, loginAs, reseed } from "./helpers";

let original: string;

beforeAll(async () => {
  await reseed();
  original = (await new Client().get("/api/admin/settings")).body.settingsMap.organization_name;
});

afterAll(async () => {
  await (await loginAs(USERS.admin)).patch("/api/admin/settings", { key: "organization_name", value: original });
});

describe("organization name", () => {
  it("is readable before sign-in (the login screen shows it) without leaking other settings", async () => {
    const res = await new Client().get("/api/admin/settings");
    expect(res.status).toBe(200);
    expect(res.body.settingsMap.organization_name).toBeTruthy();
    expect(Object.keys(res.body.settingsMap).sort()).toEqual(["default_language", "organization_name"]);
  });

  it("employees and managers cannot change it", async () => {
    for (const who of ["alex", "sarah"] as const) {
      const res = await (await loginAs(USERS[who])).patch("/api/admin/settings", { key: "organization_name", value: "Hacked Inc" });
      expect(res.status).toBe(403);
    }
    expect((await new Client().patch("/api/admin/settings", { key: "organization_name", value: "Hacked Inc" })).status).toBe(403);
    expect((await new Client().get("/api/admin/settings")).body.settingsMap.organization_name).toBe(original);
  });

  it.each(["admin", "hr"] as const)("%s can change it and everyone sees the new value", async (who) => {
    const name = `Acme ${who} S.p.A.`;
    const res = await (await loginAs(USERS[who])).patch("/api/admin/settings", { key: "organization_name", value: name });
    expect(res.status).toBe(200);
    expect((await new Client().get("/api/admin/settings")).body.settingsMap.organization_name).toBe(name);
    expect((await (await loginAs(USERS.alex)).get("/api/admin/settings")).body.settingsMap.organization_name).toBe(name);
  });

  it("rejects a request without key or value", async () => {
    const admin = await loginAs(USERS.admin);
    expect((await admin.patch("/api/admin/settings", { value: "x" })).status).toBe(400);
    expect((await admin.patch("/api/admin/settings", { key: "organization_name" })).status).toBe(400);
  });
});
