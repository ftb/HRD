import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, ssoIdentities } from "@/db/schema";
import { domainAllowed, type SsoConfig } from "@/lib/auth-mode";
import { emailOf, subjectOf, type IdClaims } from "@/lib/oidc";
import { hashPassword } from "@/lib/password";

/**
 * Which account a verified sign-in at the identity provider belongs to.
 *
 * In order:
 *  1. the identity already linked (issuer + the provider's id for the person);
 *  2. an account created by SCIM, whose externalId is that provider id;
 *  3. the account with the same email, when SSO_LINK_BY_EMAIL is on (the default) - the link is then stored, so
 *     from the next time the person is found by id and a change of email at the provider does not matter;
 *  4. a new account, when SSO_AUTO_PROVISION is on.
 * Nothing else: an unknown person gets "no_account", never a half-made one.
 */

/**
 * Why a verified sign-in is refused.
 */
export type SsoFailure = "no_account" | "deactivated" | "email_missing" | "domain_not_allowed" | "identity_conflict";

/**
 * The outcome of resolveSsoEmployee: the account and how it was found (`identity`, `scim`, `email`, `created`), or the reason for refusing.
 */
export type SsoResult =
  | { ok: true; employee: { id: number; name: string; role: string }; how: "identity" | "scim" | "email" | "created" }
  | { ok: false; reason: SsoFailure; email: string | null };

type Found = { id: number; name: string; role: string; email: string; deactivatedAt: number | null; mustChangePassword: boolean };

const columns = {
  id: employees.id,
  name: employees.name,
  role: employees.role,
  email: employees.email,
  deactivatedAt: employees.deactivatedAt,
  mustChangePassword: employees.mustChangePassword,
};

async function touch(employeeId: number, issuer: string, subject: string) {
  await db
    .update(ssoIdentities)
    .set({ lastLoginAt: Date.now() })
    .where(and(eq(ssoIdentities.issuer, issuer), eq(ssoIdentities.subject, subject), eq(ssoIdentities.employeeId, employeeId)));
}

/** A random password nobody knows: the account exists for single sign-on, and a password can still be set through recovery. */
const unusablePassword = () => hashPassword(randomBytes(32).toString("base64url"));

/**
 * Stores the link. A temporary password handed out by HR stops working at the first single sign-on, so it cannot
 * stay valid next to the identity that now vouches for the person.
 */
async function link(found: Found, issuer: string, subject: string): Promise<boolean> {
  try {
    await db.insert(ssoIdentities).values({ employeeId: found.id, issuer, subject, lastLoginAt: Date.now() });
  } catch (err) {
    // The person already has another identity for this issuer, or the identity was just linked by a parallel request.
    if ((err as { code?: string; cause?: { code?: string } }).code === "ER_DUP_ENTRY" || (err as { cause?: { code?: string } }).cause?.code === "ER_DUP_ENTRY") return false;
    throw err;
  }
  if (found.mustChangePassword) {
    await db.update(employees).set({ password: await unusablePassword(), mustChangePassword: false }).where(eq(employees.id, found.id));
  }
  return true;
}

/**
 * Finds the account for a verified id token, in the order described at the top of the file. Links or creates accounts as a side effect; never makes a half-made account.
 */
export async function resolveSsoEmployee(cfg: SsoConfig, claims: IdClaims): Promise<SsoResult> {
  const subject = subjectOf(claims);
  // An address the provider says is not verified is never used to match or create an account.
  const email = claims.email_verified === false ? null : emailOf(claims);

  // 1. Already linked.
  const [linked] = await db
    .select(columns)
    .from(ssoIdentities)
    .innerJoin(employees, eq(ssoIdentities.employeeId, employees.id))
    .where(and(eq(ssoIdentities.issuer, cfg.issuer), eq(ssoIdentities.subject, subject)));
  if (linked) {
    if (linked.deactivatedAt !== null) return { ok: false, reason: "deactivated", email: linked.email };
    await touch(linked.id, cfg.issuer, subject);
    return { ok: true, employee: linked, how: "identity" };
  }

  // 2. Created (or matched) by SCIM.
  const [byExternal] = await db.select(columns).from(employees).where(eq(employees.scimExternalId, subject));
  if (byExternal) {
    if (byExternal.deactivatedAt !== null) return { ok: false, reason: "deactivated", email: byExternal.email };
    if (!(await link(byExternal, cfg.issuer, subject))) return { ok: false, reason: "identity_conflict", email: byExternal.email };
    return { ok: true, employee: byExternal, how: "scim" };
  }

  // 3. and 4. need an address.
  if (!email) return { ok: false, reason: "email_missing", email: null };
  if (!domainAllowed(email, cfg.allowedDomains)) return { ok: false, reason: "domain_not_allowed", email };

  if (cfg.linkByEmail) {
    const [byEmail] = await db.select(columns).from(employees).where(eq(employees.email, email));
    if (byEmail) {
      if (byEmail.deactivatedAt !== null) return { ok: false, reason: "deactivated", email };
      if (!(await link(byEmail, cfg.issuer, subject))) return { ok: false, reason: "identity_conflict", email };
      return { ok: true, employee: byEmail, how: "email" };
    }
  }

  if (cfg.autoProvision) {
    const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 255) : email;
    const password = await unusablePassword();
    try {
      const [res] = await db.insert(employees).values({ name, email, password, title: "", role: "employee", scimExternalId: subject });
      const id = Number((res as { insertId: number }).insertId);
      await db.insert(ssoIdentities).values({ employeeId: id, issuer: cfg.issuer, subject, lastLoginAt: Date.now() });
      return { ok: true, employee: { id, name, role: "employee" }, how: "created" };
    } catch (err) {
      const code = (err as { code?: string; cause?: { code?: string } }).code ?? (err as { cause?: { code?: string } }).cause?.code;
      if (code === "ER_DUP_ENTRY") return { ok: false, reason: "identity_conflict", email };
      throw err;
    }
  }

  return { ok: false, reason: "no_account", email };
}
