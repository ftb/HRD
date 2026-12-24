import { NextRequest } from "next/server";
import { SCHEMA_ENTERPRISE, SCHEMA_LIST, SCHEMA_USER, scimAuthenticate, scimJson } from "@/lib/scim";

/**
 * GET /scim/v2/ResourceTypes — the one resource type, User, with the enterprise extension.
 * Access: SCIM bearer token (SCIM_TOKEN or SCIM_TOKEN_PREVIOUS) — scimAuthenticate. 404 when no token is configured, 401 for a wrong
 * one, 429 after repeated wrong tokens from one IP address. Errors use the SCIM error schema.
 * Returns: 200 ListResponse.
 */
export async function GET(req: NextRequest) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  const resource = {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:ResourceType"],
    id: "User",
    name: "User",
    endpoint: "/Users",
    schema: SCHEMA_USER,
    schemaExtensions: [{ schema: SCHEMA_ENTERPRISE, required: false }],
  };
  return scimJson({ schemas: [SCHEMA_LIST], totalResults: 1, startIndex: 1, itemsPerPage: 1, Resources: [resource] });
}
