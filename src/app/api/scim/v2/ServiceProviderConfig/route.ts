import { NextRequest } from "next/server";
import { scimAuthenticate, scimJson } from "@/lib/scim";

/**
 * GET /scim/v2/ServiceProviderConfig — what this SCIM server supports: PATCH and filters (max 200 results); no bulk, sort,
 * ETag or password change; bearer-token authentication.
 * Access: SCIM bearer token (SCIM_TOKEN or SCIM_TOKEN_PREVIOUS) — scimAuthenticate. 404 when no token is configured, 401 for a wrong
 * one, 429 after repeated wrong tokens from one IP address. Errors use the SCIM error schema.
 * Returns: 200.
 */
export async function GET(req: NextRequest) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  return scimJson({
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
    patch: { supported: true },
    bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 },
    changePassword: { supported: false },
    sort: { supported: false },
    etag: { supported: false },
    authenticationSchemes: [{ type: "oauthbearertoken", name: "Bearer token", description: "Long random token (SCIM_TOKEN)", primary: true }],
  });
}
