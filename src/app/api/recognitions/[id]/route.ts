import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recognitions } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { getEmployeeRef } from "@/lib/employee-fields";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";
import { canDeleteRecognition, canSeeRecognition } from "@/lib/recognitions";

/**
 * DELETE /api/recognitions/{id} — deletes a recognition.
 *
 * Access: signed-in, module on; the giver, or HR / HR Development / administrators. A restricted recognition the caller
 * may not see answers 404, as if it did not exist.
 * Path: `id` — the recognition id.
 * Effects: audit `recognition.delete`.
 * Returns: 200 `{ success: true }`.
 * Errors: 400 invalid id; 404 not found or not visible; 403 `module_disabled` or visible but not the giver; 401,
 * 403 `PASSWORD_CHANGE_REQUIRED`, 500.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("recognitions");
    if (off) return off;
    const id = parseInt((await context.params).id, 10);
    if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    const [row] = await db.select().from(recognitions).where(eq(recognitions.id, id));
    const target = row ? await getEmployeeRef(row.recipientId) : null;
    if (!row || !target || !canSeeRecognition(auth.session, row, target)) return NextResponse.json({ error: "Recognition not found" }, { status: 404 });
    if (!canDeleteRecognition(auth.session, row.giverId)) return NextResponse.json({ error: "Forbidden: only the giver, HR and administrators delete a recognition." }, { status: 403 });
    await db.delete(recognitions).where(eq(recognitions.id, id));
    await recordAudit(auth.session, "recognition.delete", "recognition", id, { recipientId: row.recipientId });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error deleting a recognition", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
