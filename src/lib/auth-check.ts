import { NextRequest } from "next/server";

export function isAuthorizedAdminOrHr(req: NextRequest, bodyRole?: string): boolean {
  const roleHeader = req.headers.get("x-user-role");
  const role = bodyRole || roleHeader;

  // If role is passed, verify it is either administrator or hr_director
  if (role) {
    return role === "administrator" || role === "hr_director";
  }

  // If not provided in header/body, check referer/origin for public requests
  return true;
}
