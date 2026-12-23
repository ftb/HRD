import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { keyRoles } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, privilegedOnly } from "@/lib/talent";
import { loadKeyRoles, readRoleFields } from "@/lib/succession";

/** Key roles and their successors (optional feature, HR and administrators): 404 `feature_disabled` while switched off. */
/**
 * GET /api/talent/roles — the key roles with their successors.
 *
 * Access: administrators, HR and HR Development (privilegedOnly); others get 403. Only while the
 * succession-plans feature is on, otherwise 404 `feature_disabled`.
 * Returns: 200, `{ roles }`.
 * Errors: 401 not signed in; 403 not allowed; 404 `feature_disabled`; 500 unexpected failure.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("succession"));
    if (denied) return denied;
    return NextResponse.json({ roles: await loadKeyRoles() });
  } catch (error) {
    logger.error("Error listing key roles", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/talent/roles — creates a key role.
 *
 * Access: administrators, HR and HR Development (privilegedOnly); others get 403. Only while the
 * succession-plans feature is on, otherwise 404 `feature_disabled`.
 * Body: `title` (required, up to 200 characters), `description` (up to 2000), `departmentId` (an existing
 * department, or empty), `incumbentId` (an active employee, or empty).
 * Effects: audit `key_role.create`.
 * Returns: 201, `{ role }`.
 * Errors: 400 invalid fields (message in `error`); 403; 404 `feature_disabled`; 500 unexpected failure.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("succession"));
    if (denied) return denied;

    const fields = await readRoleFields(await req.json().catch(() => ({})), false);
    if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });
    const [result] = await db.insert(keyRoles).values({ title: fields.values.title!, ...fields.values }).$returningId();
    await recordAudit(auth.session, "key_role.create", "key_role", result.id, { title: fields.values.title });
    const [role] = await loadKeyRoles([result.id]);
    return NextResponse.json({ role }, { status: 201 });
  } catch (error) {
    logger.error("Error creating key role", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
