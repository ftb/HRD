import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, loginAs, reseed } from "./helpers";
import { SCIM_TOKEN, SSO_ENABLED, scimClient } from "./mock-idp";

// The status page with SCIM on. Needs the app started with SCIM_TOKEN (TEST_SSO=1, see tests/README.md).
const suite = SSO_ENABLED ? describe : describe.skip;

let admin: Client;
let scim: Client;

beforeAll(async () => {
  if (!SSO_ENABLED) return;
  await reseed();
  admin = await loginAs(USERS.admin);
  scim = scimClient();
});

suite("sign-in status with SCIM on", () => {
  it("shows the provisioning as on, with the endpoint, and no secret", async () => {
    const { body } = await admin.get("/api/admin/sso-status");
    expect(body.scim.enabled).toBe(true);
    expect(body.scim.tokens).toBe(1);
    expect(body.scim.endpoint).toMatch(/\/api\/scim\/v2$/);
    expect(JSON.stringify(body)).not.toContain(SCIM_TOKEN);
    // the test setup has an issuer that is not tied to one Entra tenant and no allowed domains
    expect(body.warnings).toContain("domains_open");
    expect(body.warnings).toContain("unlinked_people");
  });

  it("records the last call of the provider, the changes it made and who they concern", async () => {
    const before = Date.now();
    const created = await scim.post("/api/scim/v2/Users", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      userName: "status.check@company.internal",
      displayName: "Status Check",
      externalId: "00000000-aaaa-bbbb-cccc-000000000001",
      active: true,
    });
    expect(created.status).toBe(201);
    const { body } = await admin.get("/api/admin/sso-status");
    expect(body.scim.health).toBe("ok");
    expect(body.scim.lastContactAt).toBeGreaterThan(before - 2 * 60 * 1000);
    expect(body.scim.lastChangeAt).toBeGreaterThan(before - 60 * 1000);
    expect(body.scim.last7Days["user.create"]).toBeGreaterThanOrEqual(1);
    expect(body.scim.last30Days["user.create"]).toBeGreaterThanOrEqual(body.scim.last7Days["user.create"]);
    const event = body.recent.find((e: any) => e.action === "scim.user.create" && e.employeeName === "Status Check");
    expect(event).toBeTruthy();
    expect(body.people.linked).toBeGreaterThanOrEqual(1);
    await scim.delete(`/api/scim/v2/Users/${created.body.id}`);
  });

  it("counts the calls refused for a wrong token", async () => {
    const guesser = new Client();
    guesser.setHeader("authorization", "Bearer " + "q".repeat(40));
    for (let i = 0; i < 12; i++) await guesser.get("/api/scim/v2/Users");
    const { body } = await admin.get("/api/admin/sso-status");
    expect(body.scim.blockedLast7Days).toBeGreaterThanOrEqual(1);
  });
});
