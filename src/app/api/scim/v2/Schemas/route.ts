import { NextRequest } from "next/server";
import { SCHEMA_LIST, SCHEMA_USER, scimAuthenticate, scimJson } from "@/lib/scim";

/** A short description of the User schema: the attributes the app keeps. */
export async function GET(req: NextRequest) {
  const denied = await scimAuthenticate(req);
  if (denied) return denied;
  const attr = (name: string, type = "string", extra: Record<string, unknown> = {}) => ({ name, type, multiValued: false, required: false, mutability: "readWrite", returned: "default", ...extra });
  const schema = {
    id: SCHEMA_USER,
    name: "User",
    description: "User account",
    attributes: [
      attr("userName", "string", { required: true, uniqueness: "server" }),
      attr("externalId"),
      attr("displayName"),
      attr("name", "complex", { subAttributes: [attr("formatted"), attr("givenName"), attr("familyName")] }),
      attr("title"),
      attr("preferredLanguage"),
      attr("active", "boolean"),
    ],
  };
  return scimJson({ schemas: [SCHEMA_LIST], totalResults: 1, startIndex: 1, itemsPerPage: 1, Resources: [schema] });
}
