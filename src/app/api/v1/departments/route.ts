import { NextRequest, NextResponse } from "next/server";
import { asc, gt } from "drizzle-orm";
import { db } from "@/db";
import { departments } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { pageOf, pageProblemResponse, parsePage } from "@/lib/api-v1";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/departments — the departments, ordered by id, a page at a time.
 *
 * Access: API key with the `employees:read` scope (departments are the structure the people belong to).
 * Query: `limit`, `after` as in the other lists.
 * Returns: 200, `{ data: [{ id, name, code, description }], page }`. The budget is not exposed.
 * Errors: 400 invalid parameter; 401; 403; 429; 500.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "employees:read");
  if ("response" in auth) return auth.response;
  try {
    const page = parsePage(req.nextUrl.searchParams);
    if ("problem" in page) return pageProblemResponse(page.problem);
    const rows = await db
      .select({ id: departments.id, name: departments.name, code: departments.code, description: departments.description })
      .from(departments)
      .where(gt(departments.id, page.after))
      .orderBy(asc(departments.id))
      .limit(page.limit + 1);
    return NextResponse.json(pageOf(rows, page.limit));
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/departments", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
