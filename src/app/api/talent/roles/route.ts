import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { keyRoles } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, privilegedOnly } from "@/lib/talent";
import { loadKeyRoles, readRoleFields } from "@/lib/succession";

/** Key roles and their successors (optional feature, HR and administrators): 404 `feature_disabled` while switched off. */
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
