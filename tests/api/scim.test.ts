import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";
import { SCIM_TOKEN, SSO_ENABLED, scimClient, ssoSignIn } from "./mock-idp";

// SCIM 2.0 provisioning, as Entra ID drives it. Needs the app started with SCIM_TOKEN (TEST_SSO=1, see tests/README.md).
const suite = SSO_ENABLED ? describe : describe.skip;
const PATCH = "urn:ietf:params:scim:api:messages:2.0:PatchOp";
const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

let admin: Client;
let scim: Client;

beforeAll(async () => {
  if (!SSO_ENABLED) return;
  await reseed();
  admin = await loginAs(USERS.admin);
  scim = scimClient();
});

const find = async (userName: string) => (await scim.get(`/api/scim/v2/Users?filter=${encodeURIComponent(`userName eq "${userName}"`)}`)).body;
const employee = async (email: string) => ((await admin.get("/api/employees")).body as any[]).find((e) => e.email === email);

suite("SCIM access", () => {
  it("answers 401 without a token or with a wrong one, with the SCIM error format", async () => {
    const none = await new Client().get("/api/scim/v2/Users");
    expect(none.status).toBe(401);
    expect(none.body.schemas).toContain("urn:ietf:params:scim:api:messages:2.0:Error");
    const wrong = new Client();
    wrong.setHeader("authorization", "Bearer " + "x".repeat(40));
    expect((await wrong.get("/api/scim/v2/Users")).status).toBe(401);
    // a session cookie of an administrator is no credential here
    expect((await admin.get("/api/scim/v2/Users")).status).toBe(401);
  });

  it("blocks an address that keeps guessing", async () => {
    const guesser = new Client();
    guesser.setHeader("authorization", "Bearer " + "y".repeat(40));
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await guesser.get("/api/scim/v2/Users")).status;
    expect(last).toBe(429);
    // even the right token is refused from the blocked address until the hour is over
    guesser.setHeader("authorization", `Bearer ${SCIM_TOKEN}`);
    expect((await guesser.get("/api/scim/v2/Users")).status).toBe(429);
    // other addresses are not affected
    expect((await scim.get("/api/scim/v2/ServiceProviderConfig")).status).toBe(200);
  });

  it("describes itself", async () => {
    const cfg = (await scim.get("/api/scim/v2/ServiceProviderConfig")).body;
    expect(cfg.patch.supported).toBe(true);
    expect(cfg.bulk.supported).toBe(false);
    expect((await scim.get("/api/scim/v2/ResourceTypes")).body.Resources[0].id).toBe("User");
    expect((await scim.get("/api/scim/v2/Schemas")).status).toBe(200);
  });
});

suite("SCIM provisioning", () => {
  let newId: string;

  it("creates an account that is an employee, whatever role is asked", async () => {
    const res = await scim.post("/api/scim/v2/Users", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      userName: "Giulia.Neri@company.internal",
      externalId: "oid-giulia",
      displayName: "Giulia Neri",
      name: { givenName: "Giulia", familyName: "Neri" },
      title: "Data Analyst",
      active: true,
      roles: [{ value: "administrator" }],
      role: "administrator",
      phoneNumbers: [{ type: "work", value: "+39 02 555" }],
      preferredLanguage: "it-IT",
    });
    expect(res.status).toBe(201);
    newId = res.body.id;
    expect(res.body.userName).toBe("giulia.neri@company.internal");
    expect(res.body.externalId).toBe("oid-giulia");
    expect(res.body.active).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/password|administrator/i);

    const e = await employee("giulia.neri@company.internal");
    expect(e.role).toBe("employee");
    expect(e.title).toBe("Data Analyst");
    expect(e.phone).toBe("+39 02 555");
    expect(e.preferredLanguage).toBe("it");
    expect(e.scimExternalId).toBeUndefined(); // the provider's id is not shown to the app's users
    expect(e.password).toBeUndefined();

    const audit = (await admin.get("/api/admin/audit?action=scim.user.create&limit=5")).body.entries;
    expect(audit[0].actorName).toBe("SCIM (identity provider)");
    expect(audit[0].actorId).toBeNull();
  });

  it("the new person can sign in through the provider by the id Entra gave (no email match needed)", async () => {
    const out = await ssoSignIn({ oid: "oid-giulia", email: "other.address@company.internal" });
    expect(out.error).toBeNull();
    expect((await out.client.get("/api/auth/me")).body.user.email).toBe("giulia.neri@company.internal");
  });

  it("answers 409 for a userName or externalId that exists", async () => {
    const dupe = await scim.post("/api/scim/v2/Users", { userName: "GIULIA.NERI@company.internal", displayName: "Again" });
    expect(dupe.status).toBe(409);
    expect(dupe.body.scimType).toBe("uniqueness");
    const dupeExt = await scim.post("/api/scim/v2/Users", { userName: "someone.else@company.internal", externalId: "oid-giulia", displayName: "X" });
    expect(dupeExt.status).toBe(409);
  });

  it("refuses a body with no usable email or name", async () => {
    expect((await scim.post("/api/scim/v2/Users", { userName: "not-an-email", displayName: "X" })).status).toBe(400);
    expect((await scim.post("/api/scim/v2/Users", { userName: "noname@company.internal" })).status).toBe(400);
    expect((await scim.post("/api/scim/v2/Users", [])).status).toBe(400);
  });

  it("finds people by userName (any case), externalId or id, and refuses other filters", async () => {
    expect((await find("GIULIA.neri@company.internal")).totalResults).toBe(1);
    expect((await find("nobody@company.internal")).totalResults).toBe(0);
    const byExt = await scim.get(`/api/scim/v2/Users?filter=${encodeURIComponent('externalId eq "oid-giulia"')}`);
    expect(byExt.body.Resources[0].id).toBe(newId);
    const byId = await scim.get(`/api/scim/v2/Users?filter=${encodeURIComponent(`id eq "${newId}"`)}`);
    expect(byId.body.totalResults).toBe(1);
    const bad = await scim.get(`/api/scim/v2/Users?filter=${encodeURIComponent('userName co "a"')}`);
    expect(bad.status).toBe(400);
    expect(bad.body.scimType).toBe("invalidFilter");
  });

  it("pages the list", async () => {
    const page = (await scim.get("/api/scim/v2/Users?startIndex=1&count=3")).body;
    expect(page.Resources).toHaveLength(3);
    expect(page.itemsPerPage).toBe(3);
    expect(page.totalResults).toBeGreaterThan(8);
    const next = (await scim.get("/api/scim/v2/Users?startIndex=4&count=3")).body;
    expect(next.Resources[0].id).not.toBe(page.Resources[0].id);
    expect((await scim.get("/api/scim/v2/Users?count=0")).body.Resources).toEqual([]);
  });

  it("gets and updates one account the way Entra writes PATCH", async () => {
    expect((await scim.get(`/api/scim/v2/Users/${newId}`)).body.displayName).toBe("Giulia Neri");
    const sarah = await employeeIdByEmail(admin, USERS.sarah);

    const res = await scim.patch(`/api/scim/v2/Users/${newId}`, {
      schemas: [PATCH],
      Operations: [
        { op: "Replace", path: "name.givenName", value: "Giulietta" },
        { op: "Replace", path: "title", value: "Senior Data Analyst" },
        { op: "Replace", path: `${ENT}:manager`, value: { value: String(sarah) } },
        { op: "Add", path: `${ENT}:department`, value: "Engineering & Tech" },
        { op: "Replace", path: "addresses[type eq \"work\"].streetAddress", value: "Via Roma 1" },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.displayName).toBe("Giulietta Neri");
    const e = await employee("giulia.neri@company.internal");
    expect(e.title).toBe("Senior Data Analyst");
    expect(e.managerId).toBe(sarah);
    expect(e.departmentName).toBeTruthy();
  });

  it("cannot be used to change a role, and cannot take another person's email", async () => {
    const role = await scim.patch(`/api/scim/v2/Users/${newId}`, { Operations: [{ op: "replace", path: "role", value: "administrator" }] });
    expect(role.status).toBe(200);
    expect((await employee("giulia.neri@company.internal")).role).toBe("employee");
    const clash = await scim.patch(`/api/scim/v2/Users/${newId}`, { Operations: [{ op: "replace", path: "userName", value: USERS.priya }] });
    expect(clash.status).toBe(409);
  });

  it("changes the email and keeps the person's identity", async () => {
    const res = await scim.patch(`/api/scim/v2/Users/${newId}`, { Operations: [{ op: "replace", value: { userName: "giulia.verdi@company.internal" } }] });
    expect(res.body.userName).toBe("giulia.verdi@company.internal");
    expect((await ssoSignIn({ oid: "oid-giulia", email: "x@company.internal" })).error).toBeNull();
  });

  it("adopts an account HR had already created: Entra finds it by userName, then sets the externalId", async () => {
    const existing = (await find(USERS.david)).Resources[0];
    expect(existing.externalId).toBeUndefined();
    const res = await scim.patch(`/api/scim/v2/Users/${existing.id}`, { Operations: [{ op: "Add", path: "externalId", value: "oid-david-scim" }] });
    expect(res.status).toBe(200);
    expect(res.body.externalId).toBe("oid-david-scim");
    expect((await employee(USERS.david)).role).toBe("employee"); // untouched
    const out = await ssoSignIn({ oid: "oid-david-scim", email: "david.at.provider@company.internal" });
    expect(out.error).toBeNull();
    expect((await out.client.get("/api/auth/me")).body.user.email).toBe(USERS.david);
  });

  it("DELETE switches the account off and keeps its data; PUT can switch it on", async () => {
    const hrBefore = ((await admin.get("/api/plans")).body as any[]).length;
    const del = await scim.delete(`/api/scim/v2/Users/${newId}`);
    expect(del.status).toBe(204);
    expect((await scim.get(`/api/scim/v2/Users/${newId}`)).body.active).toBe(false);
    expect((await employee("giulia.verdi@company.internal")).deactivatedAt).toBeGreaterThan(0);
    expect(((await admin.get("/api/plans")).body as any[]).length).toBe(hrBefore);

    const on = await scim.request("PUT", `/api/scim/v2/Users/${newId}`, { userName: "giulia.verdi@company.internal", displayName: "Giulietta Neri", active: true });
    expect(on.body.active).toBe(true);
  });

  it("unknown ids and malformed bodies get SCIM errors", async () => {
    expect((await scim.get("/api/scim/v2/Users/999999")).status).toBe(404);
    expect((await scim.get("/api/scim/v2/Users/abc")).status).toBe(404);
    expect((await scim.patch(`/api/scim/v2/Users/${newId}`, { nothing: true })).status).toBe(400);
    expect((await scim.patch(`/api/scim/v2/Users/${newId}`, { Operations: [{ op: "explode", path: "x" }] })).status).toBe(400);
  });

  it("records what the provider did, without the values", async () => {
    const entries = (await admin.get("/api/admin/audit?limit=100")).body.entries.filter((e: any) => e.action.startsWith("scim."));
    const actions = entries.map((e: any) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["scim.user.create", "scim.user.update", "scim.user.deactivate", "scim.user.reactivate", "scim.ip_blocked"]));
    expect(JSON.stringify(entries)).not.toContain("Senior Data Analyst");
  });
});
