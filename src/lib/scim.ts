import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { loadLanguageSettings } from "@/lib/language-settings";
import type { LanguageCode } from "@/lib/languages";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { getClientIp } from "@/lib/client-ip";
import { lockRemainingSecondsFor, registerEventFor, SCIM_IP_POLICY } from "@/lib/login-throttle";
import { appBaseUrl } from "@/lib/mail";
import { hashPassword } from "@/lib/password";
import { resolveManager } from "@/lib/employee-fields";
import { recordAudit } from "@/lib/audit";
import { touchScimContact } from "@/lib/scim-contact";
import { revokeAllSessions } from "@/lib/sessions";

/**
 * SCIM 2.0 (RFC 7643/7644) for the users of the app, as Microsoft Entra ID uses it to provision accounts:
 * create, update, switch off (and back on) a person from the directory.
 *
 * What the identity provider does and does not decide:
 *  - it decides who has an account, their name, email, job title, phone, language, department and manager line
 *    and whether the account is active;
 *  - it never decides the role (administrator, hr_development, hr, manager, employee): every account it creates is an
 *    `employee`, and an administrator changes roles in the app;
 *  - it never deletes: DELETE (and active=false) switches the account off - no sign-in, sessions ended - and keeps
 *    the plans, reviews and history that belong to the person.
 *
 * Authentication is a long random bearer token (SCIM_TOKEN) set in the Entra provisioning settings. SCIM_TOKEN_PREVIOUS
 * accepts the old one while the new one is rolled out.
 */

/**
 * SCIM schema URNs: the core User resource, the enterprise extension (department, manager), list responses and errors.
 */
export const SCHEMA_USER = "urn:ietf:params:scim:schemas:core:2.0:User";
/**
 * SCIM enterprise extension of the User resource: department and manager.
 */
export const SCHEMA_ENTERPRISE = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
/**
 * SCIM schema of a list response (`totalResults`, `Resources`).
 */
export const SCHEMA_LIST = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
/**
 * SCIM schema of an error response.
 */
export const SCHEMA_ERROR = "urn:ietf:params:scim:api:messages:2.0:Error";
const SYSTEM_ACTOR = { id: null, name: "SCIM (identity provider)" };

type Env = Record<string, string | undefined>;

/**
 * The bearer tokens that are accepted: SCIM_TOKEN plus the comma separated SCIM_TOKEN_PREVIOUS (kept while a new token
 * is rolled out). A token shorter than 32 characters is ignored, so a weak or empty setting cannot open the endpoint.
 */
export function scimTokens(env: Env = process.env): string[] {
  return [env.SCIM_TOKEN, ...(env.SCIM_TOKEN_PREVIOUS ?? "").split(",")].map((t) => t?.trim() ?? "").filter((t) => t.length >= 32);
}

/**
 * True when at least one usable token is configured; otherwise SCIM answers 404 as if it did not exist.
 */
export const scimEnabled = (env: Env = process.env) => scimTokens(env).length > 0;

const digest = (v: string) => createHash("sha256").update(v).digest();

/** True when the Authorization header carries one of the tokens. Every token is compared, so timing tells nothing. */
export function bearerMatches(header: string | null, tokens: string[]): boolean {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  if (!m) return false;
  const given = digest(m[1]);
  let ok = false;
  for (const t of tokens) if (timingSafeEqual(given, digest(t))) ok = true;
  return ok;
}

/**
 * A SCIM response: `application/scim+json`, never cached. Status 204 has no body.
 * @param body the resource, list or error to send
 * @param status HTTP status (default 200)
 */
export function scimJson(body: unknown, status = 200): NextResponse {
  return new NextResponse(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/scim+json; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * A SCIM error response (RFC 7644): `{ schemas, status, scimType?, detail }`.
 * @param scimType optional SCIM error type, e.g. "invalidValue", "uniqueness", "invalidFilter"
 */
export function scimError(status: number, detail: string, scimType?: string): NextResponse {
  return scimJson({ schemas: [SCHEMA_ERROR], status: String(status), ...(scimType ? { scimType } : {}), detail }, status);
}

/** Null when the caller may go on; otherwise the response to return. SCIM is invisible (404) when no token is configured. */
export async function scimAuthenticate(req: NextRequest): Promise<NextResponse | null> {
  const tokens = scimTokens();
  if (tokens.length === 0) return scimError(404, "Not found");

  const ip = getClientIp(req.headers);
  if (ip && (await lockRemainingSecondsFor("scim-ip", ip)) > 0) return scimError(429, "Too many requests with a wrong token");

  if (bearerMatches(req.headers.get("authorization"), tokens)) {
    await touchScimContact(); // for the status page: when the provider last called (a write at most once a minute)
    return null;
  }

  if (ip) {
    const r = await registerEventFor("scim-ip", ip, SCIM_IP_POLICY);
    if (r.lockedNow) await recordAudit(null, "scim.ip_blocked", "ip", null, { ip, failures: r.attempts });
  }
  return scimError(401, "Invalid or missing bearer token");
}

// ---------------------------------------------------------------------------------------------
// Resource <-> row

/**
 * An employee row as the SCIM resources need it: identity, contact data, language, manager id and department name, with `deactivatedAt` (epoch ms) null while the account is on.
 */
export interface UserRow {
  id: number;
  name: string;
  email: string;
  title: string;
  phone: string | null;
  preferredLanguage: string;
  scimExternalId: string | null;
  deactivatedAt: number | null;
  managerId: number | null;
  departmentName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The columns that fill a UserRow (use with a left join on departments for the department name).
 */
export const userSelect = {
  id: employees.id,
  name: employees.name,
  email: employees.email,
  title: employees.title,
  phone: employees.phone,
  preferredLanguage: employees.preferredLanguage,
  scimExternalId: employees.scimExternalId,
  deactivatedAt: employees.deactivatedAt,
  managerId: employees.managerId,
  departmentName: departments.name,
  createdAt: employees.createdAt,
  updatedAt: employees.updatedAt,
};

/**
 * Splits a full name at the first space: the first word is the given name, the rest the family name.
 */
export function splitName(name: string): { givenName: string; familyName: string } {
  const [given, ...rest] = name.trim().split(/\s+/);
  return { givenName: given ?? "", familyName: rest.join(" ") };
}

/**
 * The SCIM User resource of a row: userName is the email, `active` is false once the account is switched off, the
 * enterprise extension carries the department and the manager id, and `meta.location` is the absolute URL of the user.
 */
export function toResource(u: UserRow) {
  const { givenName, familyName } = splitName(u.name);
  const enterprise: Record<string, unknown> = {};
  if (u.departmentName) enterprise.department = u.departmentName;
  if (u.managerId !== null) enterprise.manager = { value: String(u.managerId) };
  return {
    schemas: [SCHEMA_USER, ...(Object.keys(enterprise).length ? [SCHEMA_ENTERPRISE] : [])],
    id: String(u.id),
    ...(u.scimExternalId ? { externalId: u.scimExternalId } : {}),
    userName: u.email,
    name: { formatted: u.name, givenName, familyName },
    displayName: u.name,
    title: u.title,
    preferredLanguage: u.preferredLanguage,
    active: u.deactivatedAt === null,
    emails: [{ value: u.email, type: "work", primary: true }],
    ...(u.phone ? { phoneNumbers: [{ value: u.phone, type: "work" }] } : {}),
    ...(Object.keys(enterprise).length ? { [SCHEMA_ENTERPRISE]: enterprise } : {}),
    meta: {
      resourceType: "User",
      created: u.createdAt.toISOString(),
      lastModified: u.updatedAt.toISOString(),
      location: `${appBaseUrl()}/api/scim/v2/Users/${u.id}`,
    },
  };
}

/**
 * The user with this id as a UserRow (department name included), or null when there is none.
 */
export async function loadUser(id: number): Promise<UserRow | null> {
  const [row] = await db.select(userSelect).from(employees).leftJoin(departments, eq(employees.departmentId, departments.id)).where(eq(employees.id, id));
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------
// What a request asks for, whether it comes as a full resource (POST, PUT) or as PATCH operations

/**
 * What a request asks to change, whatever its shape. A field left undefined is not touched; null clears it.
 * Built by changesFromResource (POST, PUT) or changesFromPatch (PATCH).
 */
export interface Changes {
  userName?: string | null;
  externalId?: string | null;
  active?: boolean;
  displayName?: string | null;
  formatted?: string | null;
  given?: string | null;
  family?: string | null;
  title?: string | null;
  phone?: string | null;
  preferredLanguage?: string | null;
  manager?: string | null;
  department?: string | null;
  /** Attributes we do not keep (groups, addresses, ...): accepted and ignored, as Entra expects. */
  ignored: string[];
}

const ENTERPRISE_PREFIX = SCHEMA_ENTERPRISE.toLowerCase() + ":";
const CORE_PREFIX = SCHEMA_USER.toLowerCase() + ":";

/** "urn:...:enterprise:2.0:User:manager" -> "enterprise.manager"; "name.givenName" -> "name.givenname"; filters kept for emails/phones. */
function normalizeKey(raw: string): string {
  let k = raw.trim().toLowerCase();
  if (k.startsWith(ENTERPRISE_PREFIX)) k = "enterprise." + k.slice(ENTERPRISE_PREFIX.length);
  else if (k === SCHEMA_ENTERPRISE.toLowerCase()) k = "enterprise";
  else if (k.startsWith(CORE_PREFIX)) k = k.slice(CORE_PREFIX.length);
  return k;
}

/** Entra sends booleans as the strings "True"/"False" in PATCH. */
export function parseBool(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
  }
  return null;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v.trim() : null);

/** The value of a multi-valued attribute (emails, phone numbers): the work one, else the primary, else the first. */
function pickMulti(v: unknown): string | null {
  if (typeof v === "string") return v.trim();
  if (!Array.isArray(v)) return null;
  const items = v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  const pick = items.find((i) => String(i.type).toLowerCase() === "work") ?? items.find((i) => i.primary === true) ?? items[0];
  return pick ? str(pick.value) : null;
}

/** Applies one attribute. `remove` clears it. */
export function applyAttribute(c: Changes, rawKey: string, value: unknown, remove = false): void {
  const key = normalizeKey(rawKey);
  const v = remove ? null : value;

  if (key === "enterprise" && v && typeof v === "object") {
    for (const [k, sub] of Object.entries(v as Record<string, unknown>)) applyAttribute(c, `enterprise.${k}`, sub);
    return;
  }
  if (key === "name" && v && typeof v === "object") {
    for (const [k, sub] of Object.entries(v as Record<string, unknown>)) applyAttribute(c, `name.${k}`, sub);
    return;
  }

  if (key === "username") c.userName = str(v);
  else if (key === "externalid") c.externalId = str(v) || null;
  else if (key === "active") {
    const b = parseBool(v);
    if (b !== null) c.active = b;
  } else if (key === "displayname") c.displayName = str(v);
  else if (key === "name.formatted") c.formatted = str(v);
  else if (key === "name.givenname") c.given = str(v);
  else if (key === "name.familyname") c.family = str(v);
  else if (key === "title") c.title = str(v);
  else if (key === "preferredlanguage") c.preferredLanguage = str(v);
  else if (/^phonenumbers(\[.*\])?(\.value)?$/.test(key)) c.phone = remove ? null : pickMulti(v);
  else if (key === "enterprise.manager" || key === "enterprise.manager.value") {
    c.manager = v && typeof v === "object" ? str((v as { value?: unknown }).value) : str(v);
  } else if (key === "enterprise.department") c.department = str(v);
  else c.ignored.push(key);
}

/**
 * A Changes with nothing to change.
 */
export const emptyChanges = (): Changes => ({ ignored: [] });

/** A full resource (POST body, PUT body). */
export function changesFromResource(body: Record<string, unknown>): Changes {
  const c = emptyChanges();
  for (const [k, v] of Object.entries(body)) {
    if (k === "schemas" || k === "id" || k === "meta") continue;
    // The email list is only used when no userName came with it.
    if (k === "emails") continue;
    applyAttribute(c, k, v);
  }
  if (c.userName === undefined && body.emails !== undefined) c.userName = pickMulti(body.emails);
  return c;
}

/**
 * One operation of a PATCH request, as received (nothing is trusted yet).
 */
export interface PatchOp {
  op?: unknown;
  path?: unknown;
  value?: unknown;
}

/** PATCH operations. Entra writes "Add"/"Replace"/"Remove" with a capital and sometimes puts the attributes in `value` with no path. */
export function changesFromPatch(ops: PatchOp[]): Changes | { error: string } {
  const c = emptyChanges();
  for (const o of ops) {
    const op = typeof o.op === "string" ? o.op.toLowerCase() : "";
    if (op !== "add" && op !== "replace" && op !== "remove") return { error: `Unsupported operation "${String(o.op)}"` };
    const path = typeof o.path === "string" && o.path.trim() ? o.path : null;

    if (path) {
      applyAttribute(c, path, o.value, op === "remove");
    } else if (op === "remove") {
      return { error: "A remove operation needs a path" };
    } else if (o.value && typeof o.value === "object" && !Array.isArray(o.value)) {
      for (const [k, v] of Object.entries(o.value as Record<string, unknown>)) applyAttribute(c, k, v);
    } else {
      return { error: "An operation without a path needs an object as value" };
    }
  }
  return c;
}

// ---------------------------------------------------------------------------------------------
// Writing

/**
 * The outcome of createUser / updateUser: the stored user, or the SCIM error response to send.
 */
export type WriteResult = { ok: true; user: UserRow; created?: boolean } | { ok: false; response: NextResponse };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fail = (status: number, detail: string, scimType?: string): { ok: false; response: NextResponse } => ({ ok: false, response: scimError(status, detail, scimType) });
const isDup = (err: unknown) => (err as { code?: string }).code === "ER_DUP_ENTRY" || (err as { cause?: { code?: string } }).cause?.code === "ER_DUP_ENTRY";

/** The new full name from what the request carries, `current` being the stored one (for a change of only the given or family name). */
export function nameFrom(c: Changes, current?: string): string | null {
  if (c.displayName) return c.displayName;
  if (c.formatted) return c.formatted;
  if (c.given !== undefined || c.family !== undefined) {
    const now = current ? splitName(current) : { givenName: "", familyName: "" };
    const given = c.given !== undefined ? (c.given ?? "") : now.givenName;
    const family = c.family !== undefined ? (c.family ?? "") : now.familyName;
    return `${given} ${family}`.trim() || null;
  }
  return null;
}

async function departmentIdByName(name: string): Promise<number | null> {
  const [d] = await db
    .select({ id: departments.id })
    .from(departments)
    .where(sql`LOWER(${departments.name}) = ${name.toLowerCase()} OR LOWER(${departments.code}) = ${name.toLowerCase()}`);
  return d?.id ?? null;
}

type Columns = Partial<typeof employees.$inferInsert>;

/** Columns for the attributes that are not about identity (title, phone, language, department, manager line). */
async function profileColumns(c: Changes, employeeId?: number): Promise<Columns> {
  const set: Columns = {};
  if (c.title !== undefined) set.title = c.title ?? "";
  if (c.phone !== undefined) set.phone = c.phone;
  if (c.preferredLanguage !== undefined && c.preferredLanguage) {
    const lang = c.preferredLanguage.slice(0, 2).toLowerCase();
    // a language that is not selectable (or unknown) is left alone, like an unknown department
    if ((await loadLanguageSettings()).enabled.includes(lang as LanguageCode)) set.preferredLanguage = lang;
  }
  if (c.department !== undefined) {
    if (c.department === null) set.departmentId = null;
    else {
      const id = await departmentIdByName(c.department);
      if (id !== null) set.departmentId = id; // a department the app does not have is left alone
    }
  }
  if (c.manager !== undefined) {
    const m = await resolveManager(c.manager, employeeId);
    // A manager that is not (yet) an account here is skipped: the identity provider sends the line again on its next cycle.
    if (!("error" in m)) {
      set.managerId = m.managerId;
      set.managerName = m.managerName ?? "";
    }
  }
  return set;
}

/**
 * Creates an account from SCIM changes. The userName must be an email and a name is required (400); a userName or
 * externalId already in use is a 409 `uniqueness`. The account is always an `employee` with a password nobody knows (people
 * sign in through the identity provider), and is created switched off when `active` is false. Audit `scim.user.create`.
 * Unknown departments, languages and managers are left alone, not errors.
 */
export async function createUser(c: Changes): Promise<WriteResult> {
  const email = c.userName?.toLowerCase() ?? "";
  if (!EMAIL_RE.test(email) || email.length > 255) return fail(400, "userName must be an email address", "invalidValue");
  const name = nameFrom(c);
  if (!name) return fail(400, "A name is required (displayName or name)", "invalidValue");

  const [sameEmail] = await db.select({ id: employees.id }).from(employees).where(eq(employees.email, email));
  if (sameEmail) return fail(409, "A user with this userName already exists", "uniqueness");
  if (c.externalId) {
    const [sameExt] = await db.select({ id: employees.id }).from(employees).where(eq(employees.scimExternalId, c.externalId));
    if (sameExt) return fail(409, "A user with this externalId already exists", "uniqueness");
  }

  const profile = await profileColumns(c);
  let id: number;
  try {
    const [res] = await db.insert(employees).values({
      name,
      email,
      // Nobody knows this password: the person signs in through the identity provider (or sets one with "forgot password" where passwords are allowed).
      password: await hashPassword(randomBytes(32).toString("base64url")),
      mustChangePassword: false,
      title: "",
      role: "employee",
      status: "active",
      scimExternalId: c.externalId ?? null,
      deactivatedAt: c.active === false ? Date.now() : null,
      ...profile,
    });
    id = Number((res as { insertId: number }).insertId);
  } catch (err) {
    if (isDup(err)) return fail(409, "A user with this userName or externalId already exists", "uniqueness");
    throw err;
  }
  await recordAudit(SYSTEM_ACTOR, "scim.user.create", "employee", id, { email, active: c.active !== false });
  const user = (await loadUser(id))!;
  return { ok: true, user, created: true };
}

/**
 * Applies SCIM changes to an existing user (404 when missing; 400 / 409 for an invalid or taken userName or externalId).
 * `active: false` switches the account off and ends every session of the person (audit `scim.user.deactivate`);
 * `active: true` switches it on again (audit `scim.user.reactivate`); other changes are audited as `scim.user.update` with
 * the names of the fields. Roles are never touched.
 */
export async function updateUser(id: number, c: Changes): Promise<WriteResult> {
  const current = await loadUser(id);
  if (!current) return fail(404, "User not found");

  const set: Columns = await profileColumns(c, id);

  if (c.userName !== undefined) {
    const email = c.userName?.toLowerCase() ?? "";
    if (!EMAIL_RE.test(email) || email.length > 255) return fail(400, "userName must be an email address", "invalidValue");
    if (email !== current.email) {
      const [other] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.email, email), ne(employees.id, id)));
      if (other) return fail(409, "Another user already has this userName", "uniqueness");
      set.email = email;
    }
  }
  if (c.externalId !== undefined && c.externalId !== current.scimExternalId) {
    if (c.externalId) {
      const [other] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.scimExternalId, c.externalId), ne(employees.id, id)));
      if (other) return fail(409, "Another user already has this externalId", "uniqueness");
    }
    set.scimExternalId = c.externalId;
  }
  const name = nameFrom(c, current.name);
  if (name && name !== current.name) set.name = name;

  let deactivated = false;
  let reactivated = false;
  if (c.active === false && current.deactivatedAt === null) {
    set.deactivatedAt = Date.now();
    deactivated = true;
  } else if (c.active === true && current.deactivatedAt !== null) {
    set.deactivatedAt = null;
    reactivated = true;
  }

  const fields = Object.keys(set);
  if (fields.length > 0) {
    try {
      await db.update(employees).set({ ...set, updatedAt: new Date() }).where(eq(employees.id, id));
    } catch (err) {
      if (isDup(err)) return fail(409, "userName or externalId already in use", "uniqueness");
      throw err;
    }
  }

  // Switching off ends every sign-in of the person at once; the data stays.
  if (deactivated) {
    const ended = await revokeAllSessions(id);
    await recordAudit(SYSTEM_ACTOR, "scim.user.deactivate", "employee", id, { sessionsEnded: ended });
  } else if (reactivated) {
    await recordAudit(SYSTEM_ACTOR, "scim.user.reactivate", "employee", id);
  }
  const other = fields.filter((f) => f !== "deactivatedAt");
  if (other.length > 0) await recordAudit(SYSTEM_ACTOR, "scim.user.update", "employee", id, { fields: other });

  return { ok: true, user: (await loadUser(id))! };
}

/** DELETE: the account is switched off, never removed. */
export async function deactivateUser(id: number): Promise<WriteResult> {
  return updateUser(id, { ...emptyChanges(), active: false });
}

// ---------------------------------------------------------------------------------------------
// Listing

/**
 * A parsed SCIM filter: one attribute compared with `eq` to a value.
 */
export type Filter = { attr: "username" | "externalid" | "id"; value: string };

/** The only filters Entra uses: `<attribute> eq "<value>"` on userName, externalId or id. */
export function parseFilter(raw: string | null): Filter | null | "invalid" {
  if (!raw || !raw.trim()) return null;
  const m = /^\s*(userName|externalId|id|emails\.value)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i.exec(raw);
  if (!m) return "invalid";
  const attr = m[1].toLowerCase();
  return { attr: attr === "emails.value" ? "username" : (attr as Filter["attr"]), value: m[2].replace(/\\(.)/g, "$1") };
}
