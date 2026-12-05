import { beforeAll, describe, expect, it } from "vitest";
import { Client, PASSWORD, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";
import { CLIENT_ID, ISSUER, SSO_ENABLED, SSO_ONLY, scimClient, ssoSignIn } from "./mock-idp";

// Single sign-on against a stand-in for Entra ID. Needs the app started for it: see tests/README.md (TEST_SSO=1).
const suite = SSO_ENABLED ? describe : describe.skip;

let admin: Client;

beforeAll(async () => {
  if (!SSO_ENABLED) return;
  await reseed();
  admin = await loginAs(USERS.admin);
});

const me = async (c: Client) => c.get("/api/auth/me");

suite("single sign-on", () => {
  it("tells the sign-in page whether to offer it", async () => {
    const { body } = await new Client().get("/api/auth/config");
    expect(body.ssoEnabled).toBe(true);
    expect(body.passwordPrimary).toBe(!SSO_ONLY);
  });

  it("starts with PKCE, a state and a nonce, and keeps them in a signed HttpOnly cookie", async () => {
    const c = new Client();
    const start = await c.get("/api/auth/sso/login");
    expect(start.status).toBe(303);
    const url = new URL(start.headers.get("location")!);
    expect(url.origin).toBe(ISSUER);
    expect(url.pathname).toBe("/authorize");
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")!.length).toBeGreaterThanOrEqual(43);
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/auth\/sso\/callback$/);
    expect(url.searchParams.get("state")!.length).toBeGreaterThan(20);
    expect(url.searchParams.get("nonce")!.length).toBeGreaterThan(20);
    const setCookie = start.headers.getSetCookie().find((l) => l.startsWith("hrd_sso="))!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    // Two sign-ins never share state.
    const other = new URL((await new Client().get("/api/auth/sso/login")).headers.get("location")!);
    expect(other.searchParams.get("state")).not.toBe(url.searchParams.get("state"));
  });

  it("signs in an existing person found by email, with the provider's id as identity", async () => {
    const out = await ssoSignIn({ oid: "oid-priya", email: USERS.priya, name: "Priya Patel" });
    expect(out.error).toBeNull();
    expect(out.signedIn).toBe(true);
    expect((await me(out.client)).body.user.email).toBe(USERS.priya);
    // The identity provider's id never goes to the browser.
    expect(JSON.stringify((await me(out.client)).body)).not.toContain("oid-priya");

    const audit = (await admin.get("/api/admin/audit?action=login.success&limit=20")).body.entries;
    expect(audit.some((e: any) => e.details?.method === "sso" && e.details?.link === "email")).toBe(true);
  });

  it("recognises the person by id afterwards, even when the email at the provider changed", async () => {
    const out = await ssoSignIn({ oid: "oid-priya", email: "priya.new@company.internal" });
    expect(out.error).toBeNull();
    expect((await me(out.client)).body.user.email).toBe(USERS.priya);
  });

  it("does not let another person at the provider take over an account that is already linked", async () => {
    const out = await ssoSignIn({ oid: "oid-impostor", email: USERS.priya });
    expect(out.error).toBe("identity_conflict");
    expect(out.signedIn).toBe(false);
  });

  it("refuses a person with no account (nothing is created by default)", async () => {
    const out = await ssoSignIn({ oid: "oid-nobody", email: "nobody@company.internal", name: "No Body" });
    expect(out.error).toBe("no_account");
    expect(out.signedIn).toBe(false);
    const list = (await admin.get("/api/employees")).body as any[];
    expect(list.some((e) => e.email === "nobody@company.internal")).toBe(false);
    const audit = (await admin.get("/api/admin/audit?action=login.sso_denied&limit=5")).body.entries;
    expect(audit[0].details.reason).toBe("no_account");
  });

  it("does not match on an email the provider says is unverified", async () => {
    const out = await ssoSignIn({ oid: "oid-unverified", email: USERS.david, email_verified: false });
    expect(out.error).toBe("email_missing");
    expect(out.signedIn).toBe(false);
  });

  it("refuses an answer that does not carry the state this browser started", async () => {
    expect((await ssoSignIn({ oid: "oid-x", email: USERS.david }, { state: () => "forged" })).error).toBe("invalid_state");
    // another browser has no cookie
    expect((await ssoSignIn({ oid: "oid-x", email: USERS.david }, { skipCookie: true })).error).toBe("invalid_state");
  });

  it("refuses tokens that are not right: nonce, audience, issuer, expiry, signature, algorithm", async () => {
    const claims = { oid: "oid-david", email: USERS.david };
    for (const tamper of [
      { nonce: "another-nonce" },
      { audience: "someone-else" },
      { issuer: "https://evil.example/" },
      { expired: true },
      { otherKey: true },
      { alg: "HS256" as const },
    ]) {
      const out = await ssoSignIn(claims, { tamper });
      expect(out.error, JSON.stringify(tamper)).toBe("sso_failed");
      expect(out.signedIn).toBe(false);
    }
    // ...and none of them linked David to anything
    expect((await ssoSignIn(claims)).error).toBeNull();
  });

  it("works once per answer: a replayed callback fails", async () => {
    const first = await ssoSignIn({ oid: "oid-sarah", email: USERS.sarah });
    expect(first.error).toBeNull();
    // the state cookie was spent by the first answer
    const again = await first.client.get(`/api/auth/sso/callback?code=used&state=${first.authorize.searchParams.get("state")}`);
    expect(again.headers.get("location")).toMatch(/sso_error=invalid_state/);
  });

  it("makes a temporary password given by HR useless once the person signs in through the provider", async () => {
    if (SSO_ONLY) return; // no temporary passwords are handed out in this mode (covered below)
    const created = await admin.post("/api/employees", { name: "Temp Person", email: "temp.person@company.internal", title: "Analyst" });
    expect(created.status).toBe(201);
    const temp = created.body.temporaryPassword as string;
    expect((await new Client().login("temp.person@company.internal", temp)).status).toBe(200);

    const out = await ssoSignIn({ oid: "oid-temp", email: "temp.person@company.internal" });
    expect(out.error).toBeNull();
    expect((await me(out.client)).status).toBe(200); // no password change demanded after single sign-on
    expect((await new Client().login("temp.person@company.internal", temp)).status).toBe(401);
  });

  it("signs out at once a person the provider switches off, and keeps them out", async () => {
    const scim = scimClient();
    const found = await scim.get(`/api/scim/v2/Users?filter=${encodeURIComponent(`userName eq "${USERS.alex}"`)}`);
    const alexId = found.body.Resources[0].id;
    const session = await ssoSignIn({ oid: "oid-alex", email: USERS.alex });
    expect(session.error).toBeNull();
    expect((await me(session.client)).status).toBe(200);

    const off = await scim.patch(`/api/scim/v2/Users/${alexId}`, { schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"], Operations: [{ op: "Replace", path: "active", value: "False" }] });
    expect(off.status).toBe(200);
    expect(off.body.active).toBe(false);

    expect((await me(session.client)).status).toBe(401);
    expect((await ssoSignIn({ oid: "oid-alex", email: USERS.alex })).error).toBe("deactivated");
    if (!SSO_ONLY) expect((await new Client().login(USERS.alex, PASSWORD)).status).toBe(401);

    // the data is still there for HR
    const listed = (await admin.get("/api/employees")).body as any[];
    expect(listed.find((e) => e.email === USERS.alex)?.deactivatedAt).toBeGreaterThan(0);

    const on = await scim.patch(`/api/scim/v2/Users/${alexId}`, { Operations: [{ op: "Replace", path: "active", value: "True" }] });
    expect(on.body.active).toBe(true);
    expect((await ssoSignIn({ oid: "oid-alex", email: USERS.alex })).error).toBeNull();
  });

  it("signs out of the provider too when asked (OIDC_LOGOUT_AT_IDP)", async () => {
    const out = await ssoSignIn({ oid: "oid-jordan", email: USERS.jordan });
    const res = await out.client.post("/api/auth/logout");
    expect(res.status).toBe(200);
    if (process.env.TEST_LOGOUT_AT_IDP === "1") expect(res.body.redirect).toMatch(new RegExp(`^${ISSUER}/logout\\?post_logout_redirect_uri=`));
    else expect(res.body.redirect).toBeUndefined();
    expect((await me(out.client)).status).toBe(401);
  });
});

suite("passwords next to single sign-on", () => {
  it.skipIf(SSO_ONLY)("still work in both mode", async () => {
    expect((await new Client().login(USERS.priya, PASSWORD)).status).toBe(200);
  });

  it.skipIf(!SSO_ONLY)("are refused in sso mode, except for the local administrators", async () => {
    const refused = await new Client().login(USERS.priya, PASSWORD);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("SSO_REQUIRED");
    // the same answer for an address that does not exist
    expect((await new Client().login("ghost@company.internal", "whatever-1")).status).toBe(403);
    // the break-glass administrator (SSO_LOCAL_ADMIN_EMAILS) can
    expect((await new Client().login(USERS.admin, PASSWORD)).status).toBe(200);
  });

  it.skipIf(!SSO_ONLY)("have no recovery, no HR reset and no temporary password in sso mode", async () => {
    expect((await new Client().post("/api/auth/forgot-password", { email: USERS.priya })).status).toBe(200);
    const priya = await employeeIdByEmail(admin, USERS.priya);
    const reset = await admin.post(`/api/employees/${priya}/reset-password`);
    expect(reset.status).toBe(409);
    expect(reset.body.code).toBe("SSO_ONLY");
    const created = await admin.post("/api/employees", { name: "Sso Only", email: "sso.only@company.internal", title: "Analyst" });
    expect(created.status).toBe(201);
    expect(created.body.temporaryPassword).toBeUndefined();
    expect((await admin.post("/api/employees", { name: "X", email: "x@company.internal", title: "T", password: "abcdefgh1" })).status).toBe(409);
  });
});
