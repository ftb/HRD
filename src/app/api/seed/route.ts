import { logger } from "@/lib/logger";
import { auditFromRequest, recordAudit } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { seedDatabase, SeedInProgressError } from "@/lib/seed-data";
import { requireSession } from "@/lib/auth-check";

// Seeding truncates every table, so there is deliberately no GET handler.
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
