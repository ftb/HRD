import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { employees, keyRoles, successionCandidates } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, privilegedOnly } from "@/lib/talent";
import { loadKeyRoles } from "@/lib/succession";
import { parseReadiness } from "@/lib/talent-rules";

type Ctx = { params: Promise<{ id: string }> };

async function authorize(req: NextRequest, context: Ctx) {
  const auth = await requireSession(req);
  if ("response" in auth) return { response: auth.response };
  const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("succession"));
  if (denied) return { response: denied };
  const roleId = Number((await context.params).id);
  if (!Number.isInteger(roleId) || roleId <= 0) return { response: NextResponse.json({ error: "Invalid role id" }, { status: 400 }) };
  const [role] = await db.select({ id: keyRoles.id, incumbentId: keyRoles.incumbentId }).from(keyRoles).where(eq(keyRoles.id, roleId));
  if (!role) return { response: NextResponse.json({ error: "Key role not found" }, { status: 404 }) };
  return { session: auth.session, role };
}

/** Names a successor, or changes the readiness and notes of one already named: body { employeeId, readiness, notes? }. */
export async function POST(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const body = await req.json().catch(() => ({}));
    const employeeId = Number(body.employeeId);
    const readiness = parseReadiness(body.readiness);
    if (!Number.isInteger(employeeId) || employeeId <= 0) return NextResponse.json({ error: "employeeId is required" }, { status: 400 });
    if (!readiness) return NextResponse.json({ error: "readiness must be ready_now, 1_2_years or 3_plus_years" }, { status: 400 });
    if (body.notes !== undefined && body.notes !== null && (typeof body.notes !== "string" || body.notes.length > 1000)) {
      return NextResponse.json({ error: "Invalid notes" }, { status: 400 });
    }
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
    if (employeeId === a.role.incumbentId) {
      return NextResponse.json({ error: "The person in the role cannot be their own successor", code: "incumbent" }, { status: 400 });
    }
    const [emp] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, employeeId), isNull(employees.deactivatedAt)));
    if (!emp) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

    await db
      .insert(successionCandidates)
      .values({ roleId: a.role.id, employeeId, readiness, notes })
      .onDuplicateKeyUpdate({ set: { readiness, notes } });
    await recordAudit(a.session, "key_role.set_successor", "key_role", a.role.id, { employeeId, readiness });
    const [role] = await loadKeyRoles([a.role.id]);
    return NextResponse.json({ role }, { status: 201 });
  } catch (error) {
    logger.error("Error saving successor", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Removes a successor: ?employeeId=. */
export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const employeeId = Number(new URL(req.url).searchParams.get("employeeId"));
    if (!Number.isInteger(employeeId) || employeeId <= 0) return NextResponse.json({ error: "employeeId is required" }, { status: 400 });
    const [row] = await db
      .select({ id: successionCandidates.id })
      .from(successionCandidates)
      .where(and(eq(successionCandidates.roleId, a.role.id), eq(successionCandidates.employeeId, employeeId)));
    if (!row) return NextResponse.json({ error: "The person is not a successor for this role" }, { status: 404 });
    await db.delete(successionCandidates).where(eq(successionCandidates.id, row.id));
    await recordAudit(a.session, "key_role.remove_successor", "key_role", a.role.id, { employeeId });
    const [role] = await loadKeyRoles([a.role.id]);
    return NextResponse.json({ role });
  } catch (error) {
    logger.error("Error removing successor", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
