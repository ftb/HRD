import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";

/**
 * DELETE /api/admin/api-keys/{id} — revokes an API key: it stops working at once. The row stays in the list as `revoked`,
 * so the history of who had a key is kept; revoking it again changes nothing.
 *
 * Access: administrators (requireAdministrator).
 * Effects: sets `revokedAt`; audit `api_key.revoke`.
 * Returns: 200, `{ success: true }`.
 * Errors: 401; 403; 404 no such key; 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const { id: raw } = await context.params;
    const id = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, id));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const [result] = await db.update(apiKeys).set({ revokedAt: Date.now() }).where(and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)));
    if (result.affectedRows > 0) await recordAudit(auth.session, "api_key.revoke", "api_key", id, { name: row.name });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    logger.error("Error revoking an API key", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
