import { NextRequest } from "next/server";
import { SCHEMA_ENTERPRISE, SCHEMA_LIST, SCHEMA_USER, scimAuthenticate, scimJson } from "@/lib/scim";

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
