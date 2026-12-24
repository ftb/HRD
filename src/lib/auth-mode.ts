/**
 * How people sign in, from the environment.
 *
 *   AUTH_MODE=password  (default) email and password only; single sign-on is off.
 *   AUTH_MODE=both      single sign-on and passwords.
 *   AUTH_MODE=sso       single sign-on only. Passwords stop working (login, recovery, resets by HR), except for the
 *                       accounts listed in SSO_LOCAL_ADMIN_EMAILS: the way back in when the identity provider is down.
 *
 * Single sign-on is OpenID Connect against Microsoft Entra ID (or any OIDC provider with the same claims):
 *   OIDC_TENANT_ID       the Entra directory (tenant) id; builds the issuer https://login.microsoftonline.com/<tenant>/v2.0
 *   OIDC_ISSUER          alternative to the above for another provider; must be https in production
 *   OIDC_CLIENT_ID, OIDC_CLIENT_SECRET   the app registration
 *   APP_BASE_URL         public address; the redirect address registered at the provider is APP_BASE_URL + /api/auth/sso/callback
 *   SSO_LINK_BY_EMAIL    (default true) a person who signs in for the first time is matched to the existing account
 *                        with the same email; with false only accounts already linked (or created by SCIM with the
 *                        provider's object id as externalId) can sign in
 *   SSO_AUTO_PROVISION   (default false) create an `employee` account on the first sign-in when there is none
 *   SSO_ALLOWED_DOMAINS  comma-separated email domains allowed to be linked or created by email
 *   OIDC_LOGOUT_AT_IDP   (default false) sign out of the provider too, not only of this app
 */

/** The sign-in mode chosen with AUTH_MODE. */
export type AuthMode = "password" | "both" | "sso";
/** The environment, or a stand-in for it (tests pass their own). */
type Env = Record<string, string | undefined>;

/** The sign-in mode from AUTH_MODE (default `password`, case and spaces ignored). Throws for any other value, so a typo stops the start-up. */
export function authMode(env: Env = process.env): AuthMode {
  const raw = (env.AUTH_MODE ?? "password").trim().toLowerCase();
  if (raw === "password" || raw === "both" || raw === "sso") return raw;
  throw new Error(`AUTH_MODE must be password, both or sso (got "${env.AUTH_MODE}")`);
}

/**
 * The settings of the OpenID Connect sign-in, worked out by ssoConfig. `tenantId` is set only when the issuer comes from
 * OIDC_TENANT_ID; `redirectUri` is the callback address to register at the provider.
 */
export interface SsoConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  tenantId: string | null;
  redirectUri: string;
  scopes: string;
  linkByEmail: boolean;
  autoProvision: boolean;
  allowedDomains: string[];
  logoutAtIdp: boolean;
}

/** Reads a true/false setting: `true`, `1` or `yes` are true, anything else false, and unset or empty gives `fallback`. */
const flag = (v: string | undefined, fallback: boolean) => {
  const s = v?.trim().toLowerCase();
  if (s === undefined || s === "") return fallback;
  return s === "true" || s === "1" || s === "yes";
};

/** The single-sign-on settings, or null when AUTH_MODE is password or the settings are incomplete or unsafe. */
export function ssoConfig(env: Env = process.env): SsoConfig | null {
  if (authMode(env) === "password") return null;

  const tenantId = env.OIDC_TENANT_ID?.trim() || null;
  const issuer = (env.OIDC_ISSUER?.trim() || (tenantId ? `https://login.microsoftonline.com/${tenantId}/v2.0` : "")).replace(/\/+$/, "");
  const clientId = env.OIDC_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim() ?? "";
  const base = env.APP_BASE_URL?.trim().replace(/\/+$/, "") ?? "";
  if (!issuer || !clientId || !clientSecret || !base) return null;

  // Tokens and secrets travel to the provider: https only, except for a local test provider outside production.
  if (!issuer.startsWith("https://") && !(env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(issuer))) return null;

  return {
    issuer,
    clientId,
    clientSecret,
    tenantId,
    redirectUri: `${base}/api/auth/sso/callback`,
    scopes: "openid profile email",
    linkByEmail: flag(env.SSO_LINK_BY_EMAIL, true),
    autoProvision: flag(env.SSO_AUTO_PROVISION, false),
    allowedDomains: (env.SSO_ALLOWED_DOMAINS ?? "")
      .split(",")
      .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean),
    logoutAtIdp: flag(env.OIDC_LOGOUT_AT_IDP, false),
  };
}

/** Whether single sign-on can be used (see ssoConfig). */
export function ssoEnabled(env: Env = process.env): boolean {
  return ssoConfig(env) !== null;
}

/** Emails that may still use a password when AUTH_MODE=sso (the break-glass accounts). */
export function localAdminEmails(env: Env = process.env): Set<string> {
  return new Set(
    (env.SSO_LOCAL_ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

/** Whether this person's password is in use: always, except in sso mode for anyone not in SSO_LOCAL_ADMIN_EMAILS. */
export function passwordAllowedFor(email: string, env: Env = process.env): boolean {
  if (authMode(env) !== "sso") return true;
  return localAdminEmails(env).has(email.trim().toLowerCase());
}

/**
 * Whether `email` is in one of the `allowed` domains (compared in lower case); an empty list allows every domain, and an
 * address without a domain is never allowed.
 */
export function domainAllowed(email: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true;
  const domain = email.trim().toLowerCase().split("@")[1];
  return !!domain && allowed.includes(domain);
}

/** What is wrong or risky in the sign-in settings, for a line in the log at start-up. Empty when all is well. */
export function authConfigProblems(env: Env = process.env): string[] {
  const out: string[] = [];
  let mode: AuthMode;
  try {
    mode = authMode(env);
  } catch (err) {
    return [(err as Error).message];
  }

  if (env.SCIM_TOKEN?.trim() && env.SCIM_TOKEN.trim().length < 32) out.push("SCIM_TOKEN is shorter than 32 characters: SCIM stays off.");

  if (mode === "password") return out;
  const cfg = ssoConfig(env);
  if (!cfg) {
    out.push(
      `AUTH_MODE=${mode} but single sign-on is not usable: set OIDC_TENANT_ID (or OIDC_ISSUER over https), OIDC_CLIENT_ID, OIDC_CLIENT_SECRET and APP_BASE_URL.` +
        (mode === "sso" ? " Until then only SSO_LOCAL_ADMIN_EMAILS can sign in." : "")
    );
    return out;
  }
  if (mode === "sso" && localAdminEmails(env).size === 0) {
    out.push("AUTH_MODE=sso with no SSO_LOCAL_ADMIN_EMAILS: if the identity provider is down, nobody can sign in.");
  }
  if (!cfg.tenantId && (cfg.linkByEmail || cfg.autoProvision) && cfg.allowedDomains.length === 0) {
    out.push("The issuer is not tied to one Entra tenant (no OIDC_TENANT_ID) and SSO_ALLOWED_DOMAINS is empty: set one of them, or any account of that provider could be linked by email.");
  }
  return out;
}
