import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { talentPoolMembers, talentPools } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, loadTalentPeople, privilegedOnly } from "@/lib/talent";

/** Talent pools (optional feature, HR and administrators): 404 `feature_disabled` while switched off. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("pools"));
    if (denied) return denied;

    const [pools, members] = await Promise.all([
      db.select().from(talentPools).orderBy(talentPools.name),
      db.select().from(talentPoolMembers),
    ]);
    const people = await loadTalentPeople({ kind: "ids", ids: [...new Set(members.map((m) => m.employeeId))] });
    const personById = new Map(people.map((p) => [p.id, p]));
    return NextResponse.json({
      pools: pools.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        members: members
          .filter((m) => m.poolId === p.id)
          .map((m) => personById.get(m.employeeId))
          .filter((m) => m !== undefined),
      })),
    });
  } catch (error) {
    logger.error("Error listing talent pools", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("pools"));
    if (denied) return denied;

    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" && body.description.trim() ? body.description.trim() : null;
    if (!name || name.length > 150) return NextResponse.json({ error: "Name is required (up to 150 characters)" }, { status: 400 });
    if (description && description.length > 2000) return NextResponse.json({ error: "Description is too long" }, { status: 400 });

    const [existing] = await db.select({ id: talentPools.id }).from(talentPools).where(eq(talentPools.name, name));
    if (existing) return NextResponse.json({ error: "A pool with this name already exists", code: "name_taken" }, { status: 409 });

    const [result] = await db.insert(talentPools).values({ name, description }).$returningId();
    await recordAudit(auth.session, "talent_pool.create", "talent_pool", result.id, { name });
    return NextResponse.json({ pool: { id: result.id, name, description, members: [] } }, { status: 201 });
  } catch (error) {
    logger.error("Error creating talent pool", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
