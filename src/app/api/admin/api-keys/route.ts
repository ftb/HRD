import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, employees } from "@/db/schema";
import { requireAdministrator } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { API_KEY_PROBLEM_MESSAGES, API_SCOPES, apiKeyPrefix, apiKeyView, checkNewApiKey, generateApiKey, hashApiKey } from "@/lib/api-keys";

/**
 * GET /api/admin/api-keys — the API keys of the public API (never the keys themselves or their hashes).
 *
 * Access: administrators (requireAdministrator).
 * Returns: 200, `{ keys, scopes }`: every key (newest first) with `status` (active, revoked, expired), its scopes and its
 * dates (epoch ms), and the scopes that exist.
 * Errors: 401; 403; 500.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;
    const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.id));
    return NextResponse.json({ keys: rows.map((r) => apiKeyView(r)), scopes: API_SCOPES }, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error listing API keys", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/admin/api-keys — creates an API key.
 *
 * Access: administrators (requireAdministrator).
 * Body: `name` (required, at most 120 characters), `scopes` (a non-empty list of API_SCOPES), `expiresOn` (optional future
 * day YYYY-MM-DD; the key works until the end of that day, UTC).
 * Effects: stores the SHA-256 of a new random key; audit `api_key.create` (name and scopes, never the key).
 * Returns: 201, the key as in the list plus `key`: the secret, shown this once and impossible to read again.
 * Errors: 400 (`code`: name_required, name_too_long, scopes_required, scope_invalid, expiry_invalid); 401; 403; 500.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdministrator(req);
    if ("response" in auth) return auth.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    const checked = checkNewApiKey(body as Record<string, unknown>);
    if ("problem" in checked) return NextResponse.json({ error: API_KEY_PROBLEM_MESSAGES[checked.problem], code: checked.problem }, { status: 400 });

    const key = generateApiKey();
    const [me] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, auth.session.uid));
    const [{ id }] = await db
      .insert(apiKeys)
      .values({
        name: checked.name,
        keyPrefix: apiKeyPrefix(key),
        keyHash: hashApiKey(key),
        scopes: checked.scopes.join(","),
        createdBy: auth.session.uid,
        createdByName: me?.name ?? null,
        expiresAt: checked.expiresAt,
      })
      .$returningId();
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, id));

    await recordAudit(auth.session, "api_key.create", "api_key", id, { name: checked.name, scopes: checked.scopes, expiresAt: checked.expiresAt });
    return NextResponse.json({ ...apiKeyView(row), key }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Error creating an API key", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
