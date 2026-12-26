import { NextResponse } from "next/server";
import { openApiDocument } from "@/lib/api-openapi";

/**
 * GET /api/v1/openapi.json — the OpenAPI 3 description of the public API. It describes the API, not any data, so it needs no key.
 *
 * Returns: 200, the OpenAPI document.
 */
export async function GET() {
  return NextResponse.json(openApiDocument());
}
