import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { careerBlueprints, competencies, targetRoles, trainingCourses } from "@/db/schema";
import { CatalogValidity, parseValidity } from "@/lib/catalog-validity";

/** The four catalog tables that have an active switch and validity dates (see catalog-validity.ts). */
type CatalogTable = typeof competencies | typeof trainingCourses | typeof careerBlueprints | typeof targetRoles;

/**
 * Reads active / validFrom / validTo from a create or update request. `id` is the row being updated (its stored dates
 * are checked together with the new ones), or null for a create. Returns the changes to store, or the 400 to send.
 */
export async function readValidityChanges(
  table: CatalogTable,
  id: number | null,
  body: Record<string, unknown>
): Promise<{ changes: Partial<CatalogValidity> } | { response: NextResponse }> {
  let current: Pick<CatalogValidity, "validFrom" | "validTo"> = { validFrom: null, validTo: null };
  if (id !== null) {
    const [row] = await db.select({ validFrom: table.validFrom, validTo: table.validTo }).from(table).where(eq(table.id, id)).limit(1);
    if (row) current = row;
  }
  const parsed = parseValidity(body, current);
  if (!parsed.ok) {
    return { response: NextResponse.json({ error: parsed.message, code: parsed.problem }, { status: 400 }) };
  }
  return { changes: parsed.changes };
}
