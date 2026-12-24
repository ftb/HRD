import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { employeeColumns, employeeResource } from "@/lib/api-v1";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/employees/{id} — one person.
 *
 * Access: API key with the `employees:read` scope.
 * Returns: 200, `{ data: person }` (same fields as the list).
 * Errors: 401; 403 scope missing; 404 no such person; 429; 500.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticateApiKey(req, "employees:read");
  if ("response" in auth) return auth.response;
  try {
    const { id: raw } = await context.params;
    if (!/^\d+$/.test(raw)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [row] = await db
      .select({ ...employeeColumns, departmentName: departments.name })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, Number(raw)));
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ data: employeeResource(row, row.departmentName) });
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/employees/{id}", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
