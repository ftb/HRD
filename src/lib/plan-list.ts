import { and, eq, like, or, type SQL } from "drizzle-orm";
import { departments, developmentPlans, employees } from "@/db/schema";
import { isPrivilegedRole } from "@/lib/roles";
import type { SessionData } from "@/lib/session";
import { containsPattern, parseSearch } from "@/lib/list-query";

/** What a plan list can be narrowed by (all optional). */
export interface PlanFilters {
  departmentId?: number;
  status?: string;
  employeeId?: number;
  search?: string;
}

/** Reads `departmentId`, `status`, `employeeId` and `search` from a query string; `{ problem }` when a number is not one. */
export function parsePlanFilters(params: URLSearchParams): PlanFilters | { problem: string } {
  const filters: PlanFilters = {};
  const departmentId = params.get("departmentId");
  if (departmentId && departmentId !== "all") {
    const n = parseInt(departmentId, 10);
    if (Number.isNaN(n)) return { problem: "Invalid departmentId" };
    filters.departmentId = n;
  }
  const status = params.get("status");
  if (status && status !== "all") filters.status = status;
  const employeeId = params.get("employeeId");
  if (employeeId) {
    const n = parseInt(employeeId, 10);
    if (Number.isNaN(n)) return { problem: "Invalid employeeId" };
    filters.employeeId = n;
  }
  const search = parseSearch(params);
  if (search) filters.search = search;
  return filters;
}

/**
 * The SQL conditions for a plan list (queries that join `employees` and, for the search, `departments`):
 * the plans the caller may view (the same rule as planPermissions: all of them for the privileged roles, otherwise their own
 * and, for a manager, those of their direct reports) and the filters. Search is case and accent insensitive (the database
 * collation) and looks in the plan title, employee name, target role and department name.
 */
export function planListConditions(session: SessionData, filters: PlanFilters): SQL[] {
  const conditions: SQL[] = [];
  if (!isPrivilegedRole(session.role)) {
    const mine = eq(developmentPlans.employeeId, session.uid);
    conditions.push(session.role === "manager" ? or(mine, eq(employees.managerId, session.uid))! : mine);
  }
  if (filters.departmentId !== undefined) conditions.push(eq(employees.departmentId, filters.departmentId));
  if (filters.status) conditions.push(eq(developmentPlans.status, filters.status));
  if (filters.employeeId !== undefined) conditions.push(eq(developmentPlans.employeeId, filters.employeeId));
  if (filters.search) {
    const pattern = containsPattern(filters.search);
    conditions.push(
      or(like(developmentPlans.title, pattern), like(employees.name, pattern), like(developmentPlans.targetRole, pattern), like(departments.name, pattern))!,
    );
  }
  return conditions;
}
