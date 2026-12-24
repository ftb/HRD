import { NextRequest, NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-keys";

/**
 * GET /api/v1/me — who the key is: handy to test a key before using it.
 *
 * Access: any valid API key (no scope needed).
 * Returns: 200, `{ data: { keyId, name, scopes } }`.
 * Errors: 401 invalid, revoked, expired or missing key; 429.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, null);
  if ("response" in auth) return auth.response;
  return NextResponse.json({ data: { keyId: auth.caller.id, name: auth.caller.name, scopes: auth.caller.scopes } });
}
