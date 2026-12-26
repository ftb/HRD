import { NextRequest, NextResponse } from "next/server";
import { asc, gt } from "drizzle-orm";
import { db } from "@/db";
import { competencies } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-keys";
import { competencyResource, pageOf, pageProblemResponse, parsePage } from "@/lib/api-v1";
import { isInUse } from "@/lib/catalog-validity";
import { logger } from "@/lib/logger";

/**
 * GET /api/v1/competencies — the competencies that are in use (active and inside their validity dates), ordered by id.
 *
 * Access: API key with the `catalog:read` scope.
 * Query: `limit`, `after` as in the other lists.
 * Returns: 200, `{ data: [{ id, name, category, description, benchmarks, validFrom, validTo }], page }`.
 * Errors: 400 invalid parameter; 401; 403; 429; 500.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "catalog:read");
  if ("response" in auth) return auth.response;
  try {
    const page = parsePage(req.nextUrl.searchParams);
    if ("problem" in page) return pageProblemResponse(page.problem);
    // The validity is worked out in code, so the rows are read in chunks until the page is full.
    const found: (typeof competencies.$inferSelect)[] = [];
    let cursor = page.after;
    for (;;) {
      const rows = await db.select().from(competencies).where(gt(competencies.id, cursor)).orderBy(asc(competencies.id)).limit(page.limit + 1);
      for (const r of rows) if (isInUse(r)) found.push(r);
      if (found.length > page.limit || rows.length < page.limit + 1) break;
      cursor = rows[rows.length - 1].id;
    }
    return NextResponse.json(pageOf(found.map(competencyResource), page.limit));
  } catch (error: unknown) {
    logger.error("Error in GET /api/v1/competencies", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
