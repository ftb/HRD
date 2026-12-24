import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { desc, eq, and, lt } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { retentionMonths } from "@/lib/audit-retention";

/**
 * Audit log, newest first. Administrators only.
 * Query: limit (1-200, default 50), before (an entry id, to page back), action, entity.
 *
 * Access: administrators (requireAdministrator).
 * Returns: 200 { entries, nextBefore, retentionMonths } — `details` is parsed JSON when possible; nextBefore is the id to pass as
 * `before` for the next page (null on the last page); retentionMonths 0 means never archived.
 * Errors: 401; 403 for other roles; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;

    const { searchParams } = new URL(req.url);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10) || 50));
    const before = parseInt(searchParams.get("before") ?? "", 10);
    const action = searchParams.get("action");
    const entity = searchParams.get("entity");

    const conditions = [];
    if (Number.isInteger(before)) conditions.push(lt(auditLog.id, before));
    if (action) conditions.push(eq(auditLog.action, action));
    if (entity) conditions.push(eq(auditLog.entity, entity));

    const rows = await db
      .select()
      .from(auditLog)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(auditLog.id))
      .limit(limit);

    return NextResponse.json({
      entries: rows.map((r) => ({ ...r, details: r.details ? safeParse(r.details) : null })),
      nextBefore: rows.length === limit ? rows[rows.length - 1].id : null,
      retentionMonths: retentionMonths(), // 0 = never archived
    });
  } catch (error: unknown) {
    logger.error("Error reading audit log", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

// The stored details are JSON text; text that does not parse is returned as it is.
function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
