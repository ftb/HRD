import { NextRequest, NextResponse } from "next/server";
import { bearerMatches } from "@/lib/scim";
import { collectMetrics } from "@/lib/metrics";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Prometheus metrics. Off (404) unless METRICS_TOKEN is set (at least 32 characters); the scraper sends it as
 * `Authorization: Bearer <token>`. Better still, do not publish this path on the public address at all
 * (the nginx example in docker/ only lets the internal network reach it).
 *
 * GET /api/metrics — Prometheus text exposition (version 0.0.4) of the application metrics.
 *
 * Access: no session; the bearer token must match METRICS_TOKEN (compared with `bearerMatches`).
 * Returns: 200 `text/plain` with `cache-control: no-store`.
 * Errors: 404 when METRICS_TOKEN is unset or shorter than 32 characters; 401 (with `WWW-Authenticate: Bearer`) when
 * the token is missing or wrong; 500 when collecting the metrics fails.
 */
export async function GET(req: NextRequest) {
  const token = process.env.METRICS_TOKEN?.trim() ?? "";
  if (token.length < 32) return new NextResponse("Not found", { status: 404 });
  if (!bearerMatches(req.headers.get("authorization"), [token])) return new NextResponse("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  try {
    return new NextResponse(await collectMetrics(), { headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" } });
  } catch (err) {
    logger.error("Metrics failed", err);
    return new NextResponse("Internal error", { status: 500 });
  }
}
