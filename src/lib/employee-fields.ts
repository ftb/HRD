import { getTableColumns, eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { SessionData } from "@/lib/session";
import { isPrivilegedRole } from "@/lib/auth-check";

/**
 * Who may see and manage an employee record, and which columns of it may leave the server.
 *
 * The rules live here so every handler applies the same ones: the person themselves, their direct manager (by
 * manager_id only) and the privileged roles (administrator, HR, HR Development) see the sensitive fields; the password
 * hash and the identity provider's id never go to the client.
 */

// The identity provider's id for the person (scimExternalId) is as little the client's business as the password.
const { password: _password, scimExternalId: _scimExternalId, ...employeeColumns } = getTableColumns(employees);

/** Every employee column except the password hash and the identity provider's id, plus the department name and code. */
export const employeePublicSelect = {
  ...employeeColumns,
  departmentName: departments.name,
  departmentCode: departments.code,
};

/** Fields shown only to the employee themselves, their manager, administrators, HR and HR Development. */
export const SENSITIVE_EMPLOYEE_FIELDS = ["phone", "location"] as const;

/** The part of an employee row the permission checks need: the id and the id of the direct manager. */
export type EmployeeRef = { id: number; managerId: number | null };

/**
 * True when the caller has the manager role and is the employee's manager, which is recorded by
 * employees.manager_id only. The free-text manager_name is a display label and grants nothing.
 */
export function isManagerOf(session: SessionData, emp: EmployeeRef): boolean {
  return session.role === "manager" && emp.managerId !== null && emp.managerId === session.uid && emp.id !== session.uid;
}

/** Self, their manager, administrators, HR and HR Development. */
export function canSeeSensitive(session: SessionData, emp: EmployeeRef): boolean {
  if (isPrivilegedRole(session.role)) return true;
  if (emp.id === session.uid) return true;
  return isManagerOf(session, emp);
}

/** Administrators, HR, HR Development and the employee's manager (not the employee). */
export function canManageEmployee(session: SessionData, emp: EmployeeRef): boolean {
  return isPrivilegedRole(session.role) || isManagerOf(session, emp);
}

/**
 * Who may set another person's password: administrators for anyone, HR and HR Development only for people who
 * are not administrators, HR or HR Development (otherwise they could take over a privileged account).
 * Anyone may change their own password from the profile.
 */
export function canSetPasswordOf(session: SessionData, target: { id: number; role: string }): boolean {
  if (target.id === session.uid) return true;
  if (session.role === "administrator") return true;
  return (session.role === "hr" || session.role === "hr_development") && !isPrivilegedRole(target.role);
}

/** Display label for a manager, stored next to manager_id so lists do not need a join. */
export function managerLabel(m: { name: string; title: string }): string {
  return m.title ? `${m.name} (${m.title})` : m.name;
}

/**
 * Resolves the manager chosen in a form: null/empty clears it, a number must be an existing employee
 * other than the person themselves. Returns the id and the display label, or an error message.
 */
export async function resolveManager(
  input: unknown,
  employeeId?: number
): Promise<{ managerId: number | null; managerName: string | null } | { error: string }> {
  if (input === null || input === "" || input === undefined) return { managerId: null, managerName: null };
  const id = typeof input === "number" ? input : parseInt(String(input), 10);
  if (!Number.isInteger(id) || id <= 0) return { error: "Invalid managerId" };
  if (employeeId !== undefined && id === employeeId) return { error: "An employee cannot be their own manager" };
  const [m] = await db.select({ name: employees.name, title: employees.title }).from(employees).where(eq(employees.id, id));
  if (!m) return { error: "Manager not found" };
  return { managerId: id, managerName: managerLabel(m) };
}

/** The id and manager id of an employee, for the permission checks, or null when there is no such employee. */
export async function getEmployeeRef(id: number): Promise<EmployeeRef | null> {
  const [row] = await db
    .select({ id: employees.id, managerId: employees.managerId })
    .from(employees)
    .where(eq(employees.id, id));
  return row ?? null;
}

/** Copy of an employee row with the sensitive fields (phone, location) blanked, for callers who may not see them. */
export function stripSensitive<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row };
  for (const key of SENSITIVE_EMPLOYEE_FIELDS) copy[key] = null;
  return copy as T;
}
