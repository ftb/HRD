import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { seedDatabase, SeedInProgressError } from "@/lib/seed-data";
import { requireSession } from "@/lib/auth-check";

// Seeding truncates every table, so there is deliberately no GET handler.
/**
 * POST /api/seed — empties every table and loads the demo data (a fresh demo database).
 *
 * Access: refused in production unless ALLOW_SEED=true. On a database with no employees at all (first run) it is open to
 * anyone; once there are employees it needs a signed-in administrator (requireSession, then role "administrator").
 * Body: none.
 * Effects: seedDatabase() truncates everything, then writes the first audit entry "seed.run" (no actor).
 * Returns: 200 { success: true, message }.
 * Errors: 403 in production without ALLOW_SEED, or for a signed-in non-administrator; 401 when employees exist and the
 * caller is not signed in; 409 when another seeding is already running; 500 when seeding fails. All as { success: false, error }.
 */
export async function POST(req: NextRequest) {
  try {
    // Disabled in production unless explicitly enabled.
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED !== "true") {
      return NextResponse.json({ success: false, error: "Seeding is disabled" }, { status: 403 });
    }

    // Allowed on a completely empty database (first run), otherwise administrators only.
    const [{ total }] = await db.select({ total: count() }).from(employees);
    if (total > 0) {
      const auth = await requireSession(req);
      if ("response" in auth) {
        return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
      }
      if (auth.session.role !== "administrator") {
        return NextResponse.json({ success: false, error: "Forbidden: administrators only" }, { status: 403 });
      }
    }

    await seedDatabase();
    // The seed empties the log too, so this is the first entry of the fresh database.
    await recordAudit(null, "seed.run", "database");
    return NextResponse.json({ success: true, message: "Database seeded successfully" });
  } catch (error: unknown) {
    if (error instanceof SeedInProgressError) {
      return NextResponse.json(
        { success: false, error: "Seeding is already in progress, wait for it to finish" },
        { status: 409 }
      );
    }
    logger.error("Seeding failed", error);
    return NextResponse.json({ success: false, error: "Seeding failed" }, { status: 500 });
  }
}
