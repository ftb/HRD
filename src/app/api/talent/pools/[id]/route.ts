import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { talentPools } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { featureOffResponse, privilegedOnly } from "@/lib/talent";

// Route context: the dynamic segment is the pool id.
type Ctx = { params: Promise<{ id: string }> };

// Checks access and the feature switch, and loads the pool of the route, or returns the error response.
async function authorize(req: NextRequest, context: Ctx) {
  const auth = await requireSession(req);
  if ("response" in auth) return { response: auth.response };
  const denied = privilegedOnly(auth.session) ?? (await featureOffResponse("pools"));
  if (denied) return { response: denied };
  const poolId = Number((await context.params).id);
  if (!Number.isInteger(poolId) || poolId <= 0) return { response: NextResponse.json({ error: "Invalid pool id" }, { status: 400 }) };
  const [pool] = await db.select().from(talentPools).where(eq(talentPools.id, poolId));
  if (!pool) return { response: NextResponse.json({ error: "Pool not found" }, { status: 404 }) };
  return { session: auth.session, pool };
}

/**
 * PATCH /api/talent/pools/{id} — renames a pool or changes its description.
 *
 * Access: administrators, HR and HR Development (privilegedOnly); others get 403. Only while the
 * talent-pools feature is on, otherwise 404 `feature_disabled`.
 * Path / Body: `id` — the pool id; `name` (up to 150 characters, unique), `description` (up to 2000, or null);
 * at least one must be sent.
 * Effects: audit `talent_pool.update`.
 * Returns: 200, `{ pool }`.
 * Errors: 400 invalid id, name or description, or nothing to change; 403; 404 no such pool or `feature_disabled`;
 * 409 `name_taken`; 500 unexpected failure.
 */
export async function PATCH(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    const body = await req.json().catch(() => ({}));
    const set: { name?: string; description?: string | null } = {};
    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 150) return NextResponse.json({ error: "Name is required (up to 150 characters)" }, { status: 400 });
      const [clash] = await db.select({ id: talentPools.id }).from(talentPools).where(and(eq(talentPools.name, name), ne(talentPools.id, a.pool.id)));
      if (clash) return NextResponse.json({ error: "A pool with this name already exists", code: "name_taken" }, { status: 409 });
      set.name = name;
    }
    if (body.description !== undefined) {
      if (body.description !== null && typeof body.description !== "string") return NextResponse.json({ error: "Invalid description" }, { status: 400 });
      const d = typeof body.description === "string" ? body.description.trim() : "";
      if (d.length > 2000) return NextResponse.json({ error: "Description is too long" }, { status: 400 });
      set.description = d || null;
    }
    if (Object.keys(set).length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
    await db.update(talentPools).set(set).where(eq(talentPools.id, a.pool.id));
    await recordAudit(a.session, "talent_pool.update", "talent_pool", a.pool.id, set);
    return NextResponse.json({ pool: { ...a.pool, ...set } });
  } catch (error) {
    logger.error("Error updating talent pool", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * DELETE /api/talent/pools/{id} — deletes a pool.
 *
 * Access: administrators, HR and HR Development (privilegedOnly); others get 403. Only while the
 * talent-pools feature is on, otherwise 404 `feature_disabled`.
 * Path: `id` — the pool id.
 * Effects: audit `talent_pool.delete`.
 * Returns: 200, `{ success: true }`.
 * Errors: 400 invalid id; 403; 404 no such pool or `feature_disabled`; 500 unexpected failure.
 */
export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const a = await authorize(req, context);
    if ("response" in a) return a.response;
    await db.delete(talentPools).where(eq(talentPools.id, a.pool.id));
    await recordAudit(a.session, "talent_pool.delete", "talent_pool", a.pool.id, { name: a.pool.name });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting talent pool", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
