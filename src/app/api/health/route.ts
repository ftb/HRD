import { logger } from "@/lib/logger";
import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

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
