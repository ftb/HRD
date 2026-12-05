import { describe, expect, it } from "vitest";
import { authConfigProblems, authMode, domainAllowed, localAdminEmails, passwordAllowedFor, ssoConfig, ssoEnabled } from "@/lib/auth-mode";

const base = { OIDC_TENANT_ID: "11111111-2222-3333-4444-555555555555", OIDC_CLIENT_ID: "cid", OIDC_CLIENT_SECRET: "sec", APP_BASE_URL: "https://hr.example.it/" };

describe("authMode", () => {
  it("defaults to password and accepts the three modes", () => {
    expect(authMode({})).toBe("password");
    expect(authMode({ AUTH_MODE: " SSO " })).toBe("sso");
    expect(authMode({ AUTH_MODE: "both" })).toBe("both");
  });
  it("refuses a typo instead of silently falling back", () => {
    expect(() => authMode({ AUTH_MODE: "sso-only" })).toThrow(/AUTH_MODE/);
  });
});

describe("ssoConfig", () => {
  it("is off in password mode even with every setting present", () => {
    expect(ssoConfig({ ...base })).toBeNull();
  });
  it("derives the Entra issuer from the tenant and the redirect address from APP_BASE_URL", () => {
    const c = ssoConfig({ ...base, AUTH_MODE: "both" })!;
    expect(c.issuer).toBe("https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0");
    expect(c.redirectUri).toBe("https://hr.example.it/api/auth/sso/callback");
    expect(c.tenantId).toBe(base.OIDC_TENANT_ID);
    expect(c.linkByEmail).toBe(true);
    expect(c.autoProvision).toBe(false);
  });
  it("is null when a setting is missing", () => {
    for (const k of ["OIDC_TENANT_ID", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "APP_BASE_URL"] as const) {
      expect(ssoConfig({ ...base, AUTH_MODE: "both", [k]: "" })).toBeNull();
    }
  });
  it("refuses an http issuer in production, allows a local one otherwise", () => {
    const local = { ...base, AUTH_MODE: "both", OIDC_TENANT_ID: "", OIDC_ISSUER: "http://127.0.0.1:4010" };
    expect(ssoConfig({ ...local, NODE_ENV: "production" })).toBeNull();
    expect(ssoConfig({ ...local, NODE_ENV: "development" })?.issuer).toBe("http://127.0.0.1:4010");
    expect(ssoConfig({ ...local, OIDC_ISSUER: "http://idp.example.com", NODE_ENV: "development" })).toBeNull();
  });
  it("reads the switches and the domain list", () => {
    const c = ssoConfig({ ...base, AUTH_MODE: "sso", SSO_LINK_BY_EMAIL: "false", SSO_AUTO_PROVISION: "true", SSO_ALLOWED_DOMAINS: "@Example.it, corp.example.it", OIDC_LOGOUT_AT_IDP: "1" })!;
    expect(c.linkByEmail).toBe(false);
    expect(c.autoProvision).toBe(true);
    expect(c.allowedDomains).toEqual(["example.it", "corp.example.it"]);
    expect(c.logoutAtIdp).toBe(true);
    expect(ssoEnabled({ ...base, AUTH_MODE: "sso" })).toBe(true);
  });
});

describe("passwords when single sign-on is the only way in", () => {
  const env = { AUTH_MODE: "sso", SSO_LOCAL_ADMIN_EMAILS: "Root@example.it, break@example.it" };
  it("allows passwords for everyone in password and both mode", () => {
    expect(passwordAllowedFor("anyone@example.it", { AUTH_MODE: "password" })).toBe(true);
    expect(passwordAllowedFor("anyone@example.it", { AUTH_MODE: "both" })).toBe(true);
  });
  it("allows them only for the listed local administrators in sso mode, whatever the case", () => {
    expect(passwordAllowedFor("anyone@example.it", env)).toBe(false);
    expect(passwordAllowedFor(" ROOT@example.it ", env)).toBe(true);
    expect(localAdminEmails(env).size).toBe(2);
  });
});

describe("domainAllowed", () => {
  it("allows everything with no list and only listed domains with one", () => {
    expect(domainAllowed("a@x.it", [])).toBe(true);
    expect(domainAllowed("a@x.it", ["x.it"])).toBe(true);
    expect(domainAllowed("a@evil.it", ["x.it"])).toBe(false);
    expect(domainAllowed("a@sub.x.it", ["x.it"])).toBe(false);
  });
});

describe("authConfigProblems", () => {
  it("is quiet for a sound setup, in any mode", () => {
    expect(authConfigProblems({})).toEqual([]);
    expect(authConfigProblems({ ...base, AUTH_MODE: "sso", SSO_LOCAL_ADMIN_EMAILS: "root@example.it", SCIM_TOKEN: "t".repeat(40) })).toEqual([]);
  });
  it("says so when sso mode has settings missing", () => {
    const p = authConfigProblems({ AUTH_MODE: "sso" });
    expect(p[0]).toMatch(/not usable/);
    expect(p[0]).toMatch(/SSO_LOCAL_ADMIN_EMAILS/);
  });
  it("warns about sso mode without a break-glass account, a short SCIM token, an untied issuer and a bad mode", () => {
    expect(authConfigProblems({ ...base, AUTH_MODE: "sso" }).join(" ")).toMatch(/SSO_LOCAL_ADMIN_EMAILS/);
    expect(authConfigProblems({ SCIM_TOKEN: "short" }).join(" ")).toMatch(/SCIM_TOKEN/);
    expect(authConfigProblems({ ...base, OIDC_TENANT_ID: "", OIDC_ISSUER: "https://idp.example.it", AUTH_MODE: "both" }).join(" ")).toMatch(/not tied to one Entra tenant/);
    expect(authConfigProblems({ AUTH_MODE: "nope" })[0]).toMatch(/AUTH_MODE must be/);
  });
});
