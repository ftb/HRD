import { getTableColumns, eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, departments } from "@/db/schema";
import { SessionData } from "@/lib/session";
import { isPrivilegedRole } from "@/lib/auth-check";

const { password: _password, ...employeeColumns } = getTableColumns(employees);

/** Every employee column except the password hash, plus the department name and code. */
export const employeePublicSelect = {
  ...employeeColumns,
  departmentName: departments.name,
  departmentCode: departments.code,
};

/** Fields shown only to the employee themselves, their manager, administrators and HR directors. */
export const SENSITIVE_EMPLOYEE_FIELDS = ["phone", "location"] as const;

export type EmployeeRef = { id: number; managerId: number | null; managerName: string | null };

/** Looks up the caller's name; needed only to match managers, which are stored by name in the seed data. */
export async function getCallerName(session: SessionData): Promise<string | null> {
  if (session.role !== "manager") return null;
  const [row] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, session.uid));
  return row?.name ?? null;
}

/** True when the caller is a manager and the employee reports to them (by id, or by name in legacy seed rows). */
export function isManagerOf(session: SessionData, callerName: string | null, emp: EmployeeRef): boolean {
  if (session.role !== "manager") return false;
  if (emp.managerId === session.uid) return true;
  return !!(callerName && emp.managerName && emp.managerName.toLowerCase().startsWith(callerName.toLowerCase()));
}

/** Self, their manager, administrators and HR directors. */
export function canSeeSensitive(session: SessionData, callerName: string | null, emp: EmployeeRef): boolean {
  if (isPrivilegedRole(session.role)) return true;
  if (emp.id === session.uid) return true;
  return isManagerOf(session, callerName, emp);
}

/** Administrators, HR directors and the employee's manager (not the employee). */
export function canManageEmployee(session: SessionData, callerName: string | null, emp: EmployeeRef): boolean {
  return isPrivilegedRole(session.role) || isManagerOf(session, callerName, emp);
}

export async function getEmployeeRef(id: number): Promise<EmployeeRef | null> {
  const [row] = await db
    .select({ id: employees.id, managerId: employees.managerId, managerName: employees.managerName })
    .from(employees)
    .where(eq(employees.id, id));
  return row ?? null;
}

export function stripSensitive<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row };
  for (const key of SENSITIVE_EMPLOYEE_FIELDS) copy[key] = null;
  return copy as T;
}
