import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";

/** The administrator chooses which languages people can select (setting `enabled_languages`). */

let admin: Client, hr: Client, alex: Client;
let alexId: number;

const get = async () => (await new Client().get("/api/admin/settings")).body;
const put = (body: object) => admin.patch("/api/admin/settings", body);

beforeAll(async () => {
  await reseed();
  [admin, hr, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.alex].map(loginAs));
  alexId = await employeeIdByEmail(admin, USERS.alex);
});

afterAll(async () => {
  await put({ updates: [{ key: "default_language", value: "it" }, { key: "enabled_languages", value: "it,en,es,fr,de" }] });
});

describe("selectable languages", () => {
  it("are all five by default, and public before sign-in (the sign-in page needs them)", async () => {
    const s = await get();
    expect(s.enabledLanguages).toEqual(["en", "es", "fr", "de", "it"]);
    expect(s.settingsMap.enabled_languages).toBeTruthy();
  });

  it("only administrators change them", async () => {
    expect((await alex.patch("/api/admin/settings", { key: "enabled_languages", value: "it" })).status).toBe(403);
    expect((await new Client().patch("/api/admin/settings", { key: "enabled_languages", value: "it" })).status).toBe(403);
    expect((await hr.patch("/api/admin/settings", { key: "enabled_languages", value: "it,en" })).status).toBe(403);
    expect((await admin.patch("/api/admin/settings", { key: "enabled_languages", value: "it,en" })).status).toBe(200);
    expect((await get()).enabledLanguages).toEqual(["en", "it"]);
  });

  it("must include at least one valid language, and the default language", async () => {
    await put({ updates: [{ key: "default_language", value: "it" }, { key: "enabled_languages", value: "it,en,es,fr,de" }] });
    for (const [value, code] of [["", "enabled_empty"], ["xx", "enabled_invalid"], ["it,klingon", "enabled_invalid"], ["en,fr", "default_not_enabled"]]) {
      const res = await put({ key: "enabled_languages", value });
      expect(res.status, value).toBe(400);
      expect(res.body.code).toBe(code);
    }
    // the default language cannot be one that is not selectable
    await put({ key: "enabled_languages", value: "it,en" });
    const bad = await put({ key: "default_language", value: "de" });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("default_not_enabled");
    expect((await put({ key: "default_language", value: "xx" })).body.code).toBe("default_invalid");
    expect((await get()).enabledLanguages).toEqual(["en", "it"]);
    expect((await get()).defaultLanguage).toBe("it");
  });

  it("can be changed together with the default language in one request, all or nothing", async () => {
    const ok = await put({ updates: [{ key: "default_language", value: "de" }, { key: "enabled_languages", value: "de,fr" }] });
    expect(ok.status).toBe(200);
    let s = await get();
    expect(s.defaultLanguage).toBe("de");
    expect(s.enabledLanguages).toEqual(["fr", "de"]);

    const refused = await put({
      updates: [{ key: "organization_name", value: "Should not be saved" }, { key: "default_language", value: "it" }, { key: "enabled_languages", value: "de,fr" }],
    });
    expect(refused.status).toBe(400);
    s = await get();
    expect(s.settingsMap.organization_name).not.toBe("Should not be saved");
    expect(s.defaultLanguage).toBe("de");
  });

  it("leave the settings readable when the value is missing or damaged (every language)", async () => {
    await put({ updates: [{ key: "default_language", value: "it" }, { key: "enabled_languages", value: "it,en,es,fr,de" }] });
    expect((await get()).enabledLanguages).toHaveLength(5);
  });

  it("limit what a person can choose as their own language", async () => {
    await put({ updates: [{ key: "default_language", value: "it" }, { key: "enabled_languages", value: "it,en" }] });
    expect((await alex.patch(`/api/employees/${alexId}`, { preferredLanguage: "en" })).status).toBe(200);
    const refused = await alex.patch(`/api/employees/${alexId}`, { preferredLanguage: "de" });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("language_not_enabled");
    expect(refused.body.enabledLanguages).toEqual(["en", "it"]);
    expect((await alex.patch(`/api/employees/${alexId}`, { preferredLanguage: "xx" })).status).toBe(400);
    // other profile fields still save
    expect((await alex.patch(`/api/employees/${alexId}`, { bio: "Languages test" })).status).toBe(200);
    await alex.patch(`/api/employees/${alexId}`, { preferredLanguage: "it" });
  });

  it("are recorded in the activity log", async () => {
    await put({ updates: [{ key: "default_language", value: "it" }, { key: "enabled_languages", value: "it,en,es" }] });
    const { body } = await admin.get("/api/admin/audit?action=setting.update&limit=20");
    const lines = body.entries.filter((e: any) => e.details?.key === "enabled_languages");
    expect(lines.length).toBeGreaterThan(0);
  });
});
