import { logger } from "@/lib/logger";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { eq } from "drizzle-orm";
import { employees } from "@/db/schema";
import { readSession, type SessionData } from "@/lib/session";
import type { NextRequest } from "next/server";

/**
 * The audit log: who did what, when, written by the API handlers (recordAudit, auditFromRequest) and read in the
 * Administration section. Secrets never reach the details (scrub hides them) and sensitive records log only the names
 * of the fields they changed (changedFields); old entries are archived to files by audit-retention.ts.
 */

/** `id: null` with a name is a system actor that is not a person, such as the identity provider's provisioning service. */
type Actor = { id: number | null; name?: string | null } | null;

/** Keys whose values must never reach the log, at any depth. */
const SECRET_KEYS = /pass(word)?|hash|secret|token/i;

// Copy of a details object that is safe to store: secrets hidden, long text cut to 300 characters, lists to 50 items, depth to 4 levels.
function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEYS.test(k) ? "[hidden]" : scrub(v, depth + 1),
      ])
    );
  }
  if (typeof value === "string" && value.length > 300) return value.slice(0, 300) + "…";
  return value;
}

/**
 * Records an action in the audit log. Best effort: a logging failure is reported on the server console
 * and never turns a successful request into an error.
 */
export async function recordAudit(
  actor: Actor | SessionData,
  action: string,
  entity?: string,
  entityId?: number | null,
  details?: Record<string, unknown>
): Promise<void> {
  try {
    const actorId = actor ? ("uid" in actor ? actor.uid : actor.id) : null;
    let actorName = actor && "name" in actor ? (actor.name ?? null) : null;
    if (actorId && !actorName) {
      const [row] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, actorId));
      actorName = row?.name ?? null;
    }
    await db.insert(auditLog).values({
      actorId,
      actorName,
      action,
      entity: entity ?? null,
      entityId: entityId ?? null,
      details: details ? JSON.stringify(scrub(details)) : null,
    });
    // The same event on stdout, for whoever collects logs (a SIEM, for example). Without the details: they stay in the table.
    logger.info("audit", { action, actorId, actorName, entity: entity ?? null, entityId: entityId ?? null });
  } catch (err) {
    logger.error("Audit log write failed", err);
  }
}

/** Keeps only the names of the fields that changed, not their values (for sensitive records). */
export function changedFields(body: Record<string, unknown>, allowed: readonly string[]): string[] {
  return allowed.filter((k) => body[k] !== undefined);
}

/** Same as recordAudit, for handlers that only checked the caller with a yes/no helper: the actor is read from the cookie. */
export async function auditFromRequest(
  req: NextRequest,
  action: string,
  entity?: string,
  entityId?: number | null,
  details?: Record<string, unknown>
): Promise<void> {
  const cookie = readSession(req);
  await recordAudit(cookie ? { id: cookie.uid } : null, action, entity, entityId, details);
}
