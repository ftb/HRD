import { logger } from "@/lib/logger";
import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — readiness: the process is up and the database answers `select 1`.
 *
 * Access: public (no session; load balancers and the Docker health check call it).
 * Returns: 200 { ok: true }.
 * Errors: 503 { ok: false } when the database does not answer (the reason goes to the server log only).
 */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (err: unknown) {
    // The reason goes to the server log, not to whoever asks (the route is public).
    logger.error("Health check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
