import { and, desc, eq, gte, inArray, isNotNull, isNull, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, employees, ssoIdentities, systemSettings } from "@/db/schema";
import { authMode, localAdminEmails, ssoConfig, type AuthMode } from "@/lib/auth-mode";
import { scimEnabled, scimTokens } from "@/lib/scim";
import { SCIM_CONTACT_KEY } from "@/lib/scim-contact";

/**
 * What the administration page "Sign-in and synchronization" shows: how people sign in, whether the identity provider
 * (Microsoft Entra ID) is provisioning accounts through SCIM, and what its last requests did. Everything comes from the
 * environment, the people table, the sign-in identities and the audit log; no secret is ever read or returned.
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** Entra syncs about every 40 minutes; a day of silence means provisioning stopped. */
export const SCIM_STALE_AFTER_MS = DAY;

/**
 * State of provisioning: `off` (SCIM not enabled), `waiting` (enabled, no request yet), `ok`, `stale` (silent for more than SCIM_STALE_AFTER_MS).
 */
export type ScimHealth = "off" | "waiting" | "ok" | "stale";

/**
 * Classifies provisioning from the time of the last SCIM request (ms since epoch, null if none).
 */
export function scimHealth(enabled: boolean, lastContactAt: number | null, now: number): ScimHealth {
  if (!enabled) return "off";
  if (lastContactAt === null) return "waiting";
  return now - lastContactAt > SCIM_STALE_AFTER_MS ? "stale" : "ok";
}

/**
 * Things the administration page flags as needing attention.
 */
export type StatusWarning = "auth_mode_invalid" | "scim_token_short" | "sso_not_usable" | "no_local_admin" | "scim_waiting" | "scim_stale" | "unlinked_people" | "domains_open";

/**
 * The data of the "Sign-in and synchronization" page: sign-in mode and settings, SCIM state and activity, people counts, warnings and the latest SCIM audit entries. Never contains a secret.
 */
export interface SsoStatus {
  mode: AuthMode;
  sso: {
    usable: boolean;
    issuer: string | null;
    tenantId: string | null;
    redirectUri: string | null;
    linkByEmail: boolean;
    autoProvision: boolean;
    allowedDomains: string[];
    logoutAtIdp: boolean;
    localAdmins: number;
    lastLoginAt: number | null;
    peopleSignedInLast7Days: number;
  };
  scim: {
    enabled: boolean;
    health: ScimHealth;
    endpoint: string | null;
    tokens: number;
    rotating: boolean; // an old token is still accepted next to the current one
    lastContactAt: number | null;
    lastChangeAt: number | null;
    last7Days: Record<string, number>;
    last30Days: Record<string, number>;
    blockedLast7Days: number;
  };
  people: { active: number; deactivated: number; linked: number; withSsoSignIn: number; unlinked: number };
  warnings: StatusWarning[];
  recent: { id: number; at: number; action: string; employeeId: number | null; employeeName: string | null; details: unknown }[];
}

const SCIM_CHANGE_ACTIONS = ["scim.user.create", "scim.user.update", "scim.user.deactivate", "scim.user.reactivate"];

function baseUrl(env: Record<string, string | undefined>): string | null {
  const v = env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  return v ? v : null;
}

async function actionCounts(since: Date): Promise<Record<string, number>> {
  const rows = await db
    .select({ action: auditLog.action, n: sql<number>`COUNT(*)` })
    .from(auditLog)
    .where(and(like(auditLog.action, "scim.%"), gte(auditLog.createdAt, since)))
    .groupBy(auditLog.action);
  return Object.fromEntries(rows.map((r) => [r.action.replace(/^scim\./, ""), Number(r.n)]));
}

function parseDetails(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Builds the SsoStatus from the environment (injectable for tests), the people table, the sign-in identities, the SCIM contact setting and the audit log.
 */
export async function buildSsoStatus(env: Record<string, string | undefined> = process.env, now: number = Date.now()): Promise<SsoStatus> {
  let mode: AuthMode = "password";
  let modeInvalid = false;
  try {
    mode = authMode(env);
  } catch {
    modeInvalid = true; // reported as a warning
  }
  const cfg = ssoConfig(env);
  const base = baseUrl(env);
  const tokens = scimTokens(env);
  const enabled = scimEnabled(env);

  const [activeRow] = await db.select({ n: sql<number>`COUNT(*)` }).from(employees).where(isNull(employees.deactivatedAt));
  const [deactRow] = await db.select({ n: sql<number>`COUNT(*)` }).from(employees).where(isNotNull(employees.deactivatedAt));
  const [linkedRow] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(employees)
    .where(and(isNull(employees.deactivatedAt), isNotNull(employees.scimExternalId)));
  const [identityRow] = await db
    .select({ n: sql<number>`COUNT(DISTINCT ${ssoIdentities.employeeId})` })
    .from(ssoIdentities)
    .innerJoin(employees, eq(employees.id, ssoIdentities.employeeId))
    .where(isNull(employees.deactivatedAt));
  const [unlinkedRow] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(employees)
    .where(
      and(
        isNull(employees.deactivatedAt),
        isNull(employees.scimExternalId),
        sql`NOT EXISTS (SELECT 1 FROM ${ssoIdentities} WHERE ${ssoIdentities.employeeId} = ${employees.id})`
      )
    );
  const [loginRow] = await db
    .select({
      last: sql<number | null>`MAX(${ssoIdentities.lastLoginAt})`,
      recent: sql<number>`COUNT(CASE WHEN ${ssoIdentities.lastLoginAt} >= ${now - 7 * DAY} THEN 1 END)`,
    })
    .from(ssoIdentities);

  const [contact] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SCIM_CONTACT_KEY));
  const lastContactAt = contact && Number.isFinite(Number(contact.value)) ? Number(contact.value) : null;

  const last7Days = await actionCounts(new Date(now - 7 * DAY));
  const last30Days = await actionCounts(new Date(now - 30 * DAY));
  const [changeRow] = await db
    .select({ at: auditLog.createdAt })
    .from(auditLog)
    .where(inArray(auditLog.action, SCIM_CHANGE_ACTIONS))
    .orderBy(desc(auditLog.id))
    .limit(1);
  const lastChangeAt = changeRow ? changeRow.at.getTime() : null;

  const recentRows = await db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      action: auditLog.action,
      entityId: auditLog.entityId,
      details: auditLog.details,
      employeeName: employees.name,
    })
    .from(auditLog)
    .leftJoin(employees, and(eq(auditLog.entity, "employee"), eq(employees.id, auditLog.entityId)))
    .where(like(auditLog.action, "scim.%"))
    .orderBy(desc(auditLog.id))
    .limit(15);

  const health = scimHealth(enabled, lastContactAt, now);
  const people = {
    active: Number(activeRow?.n ?? 0),
    deactivated: Number(deactRow?.n ?? 0),
    linked: Number(linkedRow?.n ?? 0),
    withSsoSignIn: Number(identityRow?.n ?? 0),
    unlinked: Number(unlinkedRow?.n ?? 0),
  };

  const warnings: StatusWarning[] = [];
  if (modeInvalid) warnings.push("auth_mode_invalid");
  const rawToken = env.SCIM_TOKEN?.trim();
  if (rawToken && rawToken.length < 32) warnings.push("scim_token_short");
  if (mode !== "password" && !cfg) warnings.push("sso_not_usable");
  if (mode === "sso" && cfg && localAdminEmails(env).size === 0) warnings.push("no_local_admin");
  if (health === "waiting") warnings.push("scim_waiting");
  if (health === "stale") warnings.push("scim_stale");
  // In sso mode a person who is neither provisioned nor already signed in can only get in by email match, if allowed.
  if (mode !== "password" && people.unlinked > 0) warnings.push("unlinked_people");
  if (cfg && !cfg.tenantId && cfg.allowedDomains.length === 0 && (cfg.linkByEmail || cfg.autoProvision)) warnings.push("domains_open");

  return {
    mode,
    sso: {
      usable: cfg !== null,
      issuer: cfg?.issuer ?? null,
      tenantId: cfg?.tenantId ?? null,
      redirectUri: cfg?.redirectUri ?? null,
      linkByEmail: cfg?.linkByEmail ?? false,
      autoProvision: cfg?.autoProvision ?? false,
      allowedDomains: cfg?.allowedDomains ?? [],
      logoutAtIdp: cfg?.logoutAtIdp ?? false,
      localAdmins: localAdminEmails(env).size,
      lastLoginAt: loginRow?.last ? Number(loginRow.last) : null,
      peopleSignedInLast7Days: Number(loginRow?.recent ?? 0),
    },
    scim: {
      enabled,
      health,
      endpoint: enabled && base ? `${base}/api/scim/v2` : null,
      tokens: tokens.length,
      rotating: tokens.length > 1,
      lastContactAt,
      lastChangeAt,
      last7Days,
      last30Days,
      blockedLast7Days: last7Days["ip_blocked"] ?? 0,
    },
    people,
    warnings,
    recent: recentRows.map((r) => ({
      id: r.id,
      at: r.createdAt.getTime(),
      action: r.action,
      employeeId: r.entityId,
      employeeName: r.employeeName,
      details: parseDetails(r.details),
    })),
  };
}
