import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { employees, talentPoolMembers, talentPools } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, loadTalentPeople, privilegedOnly } from "@/lib/talent";

type Ctx = { params: Promise<{ id: string }> };

async function authorize(req: NextRequest, context: Ctx) {
  const auth = await requireSession(req);
  if ("response" in auth) return { response: auth.response };
  const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("pools"));
  if (denied) return { response: denied };
  const poolId = Number((await context.params).id);
  if (!Number.isInteger(poolId) || poolId <= 0) return { response: NextResponse.json({ error: "Invalid pool id" }, { status: 400 }) };
  const [pool] = await db.select({ id: talentPools.id }).from(talentPools).where(eq(talentPools.id, poolId));
  if (!pool) return { response: NextResponse.json({ error: "Pool not found" }, { status: 404 }) };
  return { session: auth.session, poolId };
}

/** Adds a person to the pool: body { employeeId }. Adding someone already in it is not an error. */
export async function POST(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const body = await req.json().catch(() => ({}));
    const employeeId = Number(body.employeeId);
    if (!Number.isInteger(employeeId) || employeeId <= 0) return NextResponse.json({ error: "employeeId is required" }, { status: 400 });
    const [emp] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, employeeId), isNull(employees.deactivatedAt)));
    if (!emp) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

    await db.insert(talentPoolMembers).values({ poolId: a.poolId, employeeId }).onDuplicateKeyUpdate({ set: { poolId: a.poolId } });
    await recordAudit(a.session, "talent_pool.add_member", "talent_pool", a.poolId, { employeeId });
    const [person] = await loadTalentPeople({ kind: "ids", ids: [employeeId] });
    return NextResponse.json({ person }, { status: 201 });
  } catch (error) {
    logger.error("Error adding pool member", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/** Removes a person from the pool: ?employeeId=. */
export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const employeeId = Number(new URL(req.url).searchParams.get("employeeId"));
    if (!Number.isInteger(employeeId) || employeeId <= 0) return NextResponse.json({ error: "employeeId is required" }, { status: 400 });
    const [row] = await db
      .select({ id: talentPoolMembers.id })
      .from(talentPoolMembers)
      .where(and(eq(talentPoolMembers.poolId, a.poolId), eq(talentPoolMembers.employeeId, employeeId)));
    if (!row) return NextResponse.json({ error: "The person is not in this pool" }, { status: 404 });
    await db.delete(talentPoolMembers).where(eq(talentPoolMembers.id, row.id));
    await recordAudit(a.session, "talent_pool.remove_member", "talent_pool", a.poolId, { employeeId });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error removing pool member", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
