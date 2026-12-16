import { describe, expect, it } from "vitest";
import { Client } from "./helpers";
import { SSO_ENABLED } from "./mock-idp";

// Without AUTH_MODE / SCIM_TOKEN in the environment (the default) nothing of single sign-on or SCIM is reachable.
const suite = SSO_ENABLED ? describe.skip : describe;

suite("single sign-on and SCIM turned off (default)", () => {
  it("the sign-in page is told not to offer single sign-on", async () => {
    const { body } = await new Client().get("/api/auth/config");
    expect(body).toMatchObject({ ssoEnabled: false, passwordPrimary: true, mode: "password" });
  });

  it("starting a single sign-on sends the browser back to the sign-in page with a reason", async () => {
    const res = await new Client().get("/api/auth/sso/login");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/\/login\?sso_error=not_configured$/);
    const cb = await new Client().get("/api/auth/sso/callback?code=x&state=y");
    expect(cb.headers.get("location")).toMatch(/sso_error=not_configured$/);
  });

  it("SCIM does not exist: 404 even with a bearer token", async (ctx) => {
    // The app answers 401 (not 404) when it was started with a SCIM_TOKEN: then SCIM is on and this test, which is about
    // the default configuration, cannot say anything. Skip with the reason instead of failing for the wrong cause.
    const probe = await new Client().get("/api/scim/v2/Users");
    if (probe.status === 401) {
      ctx.skip(
        "the app was started with a SCIM_TOKEN (check the environment, .env and .env.local): SCIM is on, so this default-configuration test does not apply. " +
          "Restart the app without SCIM_TOKEN to run it, or run the SSO and SCIM files with TEST_SSO=1 (see tests/README.md)."
      );
    }
    expect(probe.status).toBe(404);
    const c = new Client();
    c.setHeader("authorization", "Bearer " + "z".repeat(40));
    expect((await c.get("/api/scim/v2/Users")).status).toBe(404);
    expect((await c.post("/api/scim/v2/Users", { userName: "a@b.it", displayName: "A" })).status).toBe(404);
  });
});
