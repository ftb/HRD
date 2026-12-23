import { logger } from "@/lib/logger";
import { NextRequest } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import {
  changesFromResource,
  createUser,
  parseFilter,
  SCHEMA_LIST,
  scimAuthenticate,
  scimError,
  scimJson,
  toResource,
  userSelect,
} from "@/lib/scim";

/**
 * Lists users (with the `eq` filters Entra uses to see whether a person already exists).
 *
 * GET /scim/v2/Users?filter=&startIndex=&count=
 * Access: SCIM bearer token (SCIM_TOKEN or SCIM_TOKEN_PREVIOUS) — scimAuthenticate. 404 when no token is configured, 401 for a wrong
 * one, 429 after repeated wrong tokens from one IP address. Errors use the SCIM error schema.
 * Query: filter — only `userName eq`, `externalId eq`, `id eq` (400 invalidFilter otherwise); startIndex (default 1); count (default 100, max 200).
 * Returns: 200 ListResponse of User resources ordered by id.
 */
export async function GET(req: NextRequest) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const params = req.nextUrl.searchParams;
    const filter = parseFilter(params.get("filter"));
    if (filter === "invalid") return scimError(400, 'Only filters like userName eq "..." , externalId eq "..." and id eq "..." are supported', "invalidFilter");

    const startIndex = Math.max(1, parseInt(params.get("startIndex") ?? "1", 10) || 1);
    const rawCount = parseInt(params.get("count") ?? "100", 10);
    const count = Math.min(200, Math.max(0, Number.isNaN(rawCount) ? 100 : rawCount));

    let where;
    if (filter) {
      if (filter.attr === "username") where = eq(employees.email, filter.value.toLowerCase());
      else if (filter.attr === "externalid") where = eq(employees.scimExternalId, filter.value);
      else where = eq(employees.id, /^\d+$/.test(filter.value) ? parseInt(filter.value, 10) : -1);
    }

    const [{ total }] = await db.select({ total: sql<number>`count(*)` }).from(employees).where(where);
    const rows =
      count === 0
        ? []
        : await db
            .select(userSelect)
            .from(employees)
            .leftJoin(departments, eq(employees.departmentId, departments.id))
            .where(where)
            .orderBy(asc(employees.id))
            .limit(count)
            .offset(startIndex - 1);

    return scimJson({
      schemas: [SCHEMA_LIST],
      totalResults: Number(total),
      startIndex,
      itemsPerPage: rows.length,
      Resources: rows.map(toResource),
    });
  } catch (err) {
    logger.error("SCIM list failed", err);
    return scimError(500, "Internal error");
  }
}

/**
 * Creates an account (role employee). An existing userName is a 409: Entra then looks the person up and updates that account.
 *
 * POST /scim/v2/Users
 * Access: SCIM bearer token (SCIM_TOKEN or SCIM_TOKEN_PREVIOUS) — scimAuthenticate. 404 when no token is configured, 401 for a wrong
 * one, 429 after repeated wrong tokens from one IP address. Errors use the SCIM error schema.
 * Body: a SCIM User (userName must be an email; displayName or name required). Audit "scim.user.create".
 * Returns: 201 with the User.
 * Errors: 400 invalidSyntax / invalidValue; 409 uniqueness for an existing userName or externalId.
 */
export async function POST(req: NextRequest) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return scimError(400, "The body must be a JSON object", "invalidSyntax");
    const result = await createUser(changesFromResource(body as Record<string, unknown>));
    if (!result.ok) return result.response;
    return scimJson(toResource(result.user), 201);
  } catch (err) {
    logger.error("SCIM create failed", err);
    return scimError(500, "Internal error");
  }
}
