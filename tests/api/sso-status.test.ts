import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, loginAs, reseed } from "./helpers";
import { SSO_ENABLED } from "./mock-idp";

// The sign-in and synchronization status page, in the default configuration (password only, SCIM off).
const suite = SSO_ENABLED ? describe.skip : describe;

suite("sign-in status (default configuration)", () => {
  let admin: Client;

  beforeAll(async () => {
    if (SSO_ENABLED) return;
    await reseed();
    admin = await loginAs(USERS.admin);
  });

  it("is for administrators and HR only", async () => {
    expect((await new Client().get("/api/admin/sso-status")).status).toBe(401);
    for (const email of [USERS.alex, USERS.sarah]) {
      expect((await (await loginAs(email)).get("/api/admin/sso-status")).status).toBe(403);
    }
    expect((await (await loginAs(USERS.hr)).get("/api/admin/sso-status")).status).toBe(200);
    expect((await admin.get("/api/admin/sso-status")).status).toBe(200);
  });

  it("says that passwords are the only way in and that SCIM is off", async () => {
    const { body } = await admin.get("/api/admin/sso-status");
    expect(body.mode).toBe("password");
    expect(body.sso.usable).toBe(false);
    expect(body.scim).toMatchObject({ enabled: false, health: "off", endpoint: null, tokens: 0, rotating: false });
    expect(body.warnings).toEqual([]);
  });

  it("counts the people: active, deactivated and not linked to a provider", async () => {
    const { body } = await admin.get("/api/admin/sso-status");
    const staff = (await admin.get("/api/employees")).body as { deactivatedAt?: number | null }[];
    expect(body.people.active + body.people.deactivated).toBe(staff.length);
    expect(body.people.active).toBeGreaterThan(0);
    // nobody has been provisioned or signed in with Microsoft in the demo data
    expect(body.people.linked).toBe(0);
    expect(body.people.withSsoSignIn).toBe(0);
    expect(body.people.unlinked).toBe(body.people.active);
  });

  it("never returns a secret or the token", async () => {
    const text = JSON.stringify((await admin.get("/api/admin/sso-status")).body).toLowerCase();
    expect(text).not.toContain("secret");
    expect(text).not.toMatch(/bearer/);
  });
});
