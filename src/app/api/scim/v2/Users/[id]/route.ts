import { logger } from "@/lib/logger";
import { NextRequest } from "next/server";
import {
  changesFromPatch,
  changesFromResource,
  deactivateUser,
  loadUser,
  scimAuthenticate,
  scimError,
  scimJson,
  toResource,
  updateUser,
  type PatchOp,
} from "@/lib/scim";

type Ctx = { params: Promise<{ id: string }> };

async function idOf(ctx: Ctx): Promise<number | null> {
  const { id } = await ctx.params;
  return /^\d{1,10}$/.test(id) ? parseInt(id, 10) : null;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const id = await idOf(ctx);
    const user = id === null ? null : await loadUser(id);
    return user ? scimJson(toResource(user)) : scimError(404, "User not found");
  } catch (err) {
    logger.error("SCIM get failed", err);
    return scimError(500, "Internal error");
  }
}

/** Replaces the attributes the request carries; attributes it leaves out stay as they are. */
export async function PUT(req: NextRequest, ctx: Ctx) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const id = await idOf(ctx);
    if (id === null) return scimError(404, "User not found");
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return scimError(400, "The body must be a JSON object", "invalidSyntax");
    const result = await updateUser(id, changesFromResource(body as Record<string, unknown>));
    return result.ok ? scimJson(toResource(result.user)) : result.response;
  } catch (err) {
    logger.error("SCIM replace failed", err);
    return scimError(500, "Internal error");
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const id = await idOf(ctx);
    if (id === null) return scimError(404, "User not found");
    const body = await req.json().catch(() => null);
    const ops = body && typeof body === "object" ? (body as { Operations?: unknown }).Operations : null;
    if (!Array.isArray(ops)) return scimError(400, "Operations is required", "invalidSyntax");
    const changes = changesFromPatch(ops as PatchOp[]);
    if ("error" in changes) return scimError(400, changes.error, "invalidSyntax");
    const result = await updateUser(id, changes);
    return result.ok ? scimJson(toResource(result.user)) : result.response;
  } catch (err) {
    logger.error("SCIM patch failed", err);
    return scimError(500, "Internal error");
  }
}

/** The account is switched off, never removed: plans, reviews and history belong to the organisation. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  try {
    const id = await idOf(ctx);
    if (id === null) return scimError(404, "User not found");
    const result = await deactivateUser(id);
    return result.ok ? scimJson(null, 204) : result.response;
  } catch (err) {
    logger.error("SCIM delete failed", err);
    return scimError(500, "Internal error");
  }
}
