import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { keyRoles } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, privilegedOnly } from "@/lib/talent";
import { loadKeyRoles, readRoleFields } from "@/lib/succession";

type Ctx = { params: Promise<{ id: string }> };

async function authorize(req: NextRequest, context: Ctx) {
  const auth = await requireSession(req);
  if ("response" in auth) return { response: auth.response };
  const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("succession"));
  if (denied) return { response: denied };
  const roleId = Number((await context.params).id);
  if (!Number.isInteger(roleId) || roleId <= 0) return { response: NextResponse.json({ error: "Invalid role id" }, { status: 400 }) };
  const [role] = await db.select().from(keyRoles).where(eq(keyRoles.id, roleId));
  if (!role) return { response: NextResponse.json({ error: "Key role not found" }, { status: 404 }) };
  return { session: auth.session, role };
}

export async function PATCH(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const fields = await readRoleFields(await req.json().catch(() => ({})), true);
    if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });
    if (Object.keys(fields.values).length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
    await db.update(keyRoles).set(fields.values).where(eq(keyRoles.id, a.role.id));
    await recordAudit(a.session, "key_role.update", "key_role", a.role.id, fields.values);
    const [role] = await loadKeyRoles([a.role.id]);
    return NextResponse.json({ role });
  } catch (error) {
    logger.error("Error updating key role", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    await db.delete(keyRoles).where(eq(keyRoles.id, a.role.id));
    await recordAudit(a.session, "key_role.delete", "key_role", a.role.id, { title: a.role.title });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting key role", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
