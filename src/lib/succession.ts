import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, keyRoles, successionCandidates } from "@/db/schema";
import { compareReadiness, coverageOf, parseReadiness } from "@/lib/talent-rules";
import { loadTalentPeople } from "@/lib/talent";
import type { KeyRole } from "@/types/talent";

/**
 * A key role as shown: incumbent, successors ordered by readiness, coverage and whether the incumbent is a flight risk.
 */
export type KeyRoleView = KeyRole;

/** Key roles with the incumbent and the successors, best prepared successor first. `ids` limits the list. */
export async function loadKeyRoles(ids?: number[]): Promise<KeyRoleView[]> {
  const base = db
    .select({
      id: keyRoles.id,
      title: keyRoles.title,
      departmentId: keyRoles.departmentId,
      departmentName: departments.name,
      description: keyRoles.description,
      incumbentId: keyRoles.incumbentId,
    })
    .from(keyRoles)
    .leftJoin(departments, eq(keyRoles.departmentId, departments.id));
  const roles = await (ids ? base.where(inArray(keyRoles.id, ids)) : base).orderBy(keyRoles.title);
  if (roles.length === 0) return [];

  const candidates = await db.select().from(successionCandidates).where(inArray(successionCandidates.roleId, roles.map((r) => r.id)));
  const personIds = [...new Set([...candidates.map((c) => c.employeeId), ...roles.flatMap((r) => (r.incumbentId ? [r.incumbentId] : []))])];
  const people = await loadTalentPeople({ kind: "ids", ids: personIds });
  const byId = new Map(people.map((p) => [p.id, p]));

  return roles.map((r) => {
    const successors = candidates
      .filter((c) => c.roleId === r.id && byId.has(c.employeeId))
      .map((c) => ({ person: byId.get(c.employeeId)!, readiness: parseReadiness(c.readiness) ?? "3_plus_years", notes: c.notes }))
      .sort((a, b) => compareReadiness(a.readiness, b.readiness) || a.person.name.localeCompare(b.person.name));
    const incumbent = r.incumbentId ? (byId.get(r.incumbentId) ?? null) : null;
    return {
      id: r.id,
      title: r.title,
      departmentId: r.departmentId,
      departmentName: r.departmentName,
      description: r.description,
      incumbent,
      successors,
      coverage: coverageOf(successors.map((s) => s.readiness)),
      incumbentAtRisk: incumbent?.ratings?.flightRisk === 3,
    };
  });
}

/** The fields of a key role from a request body: a message when something is wrong. */
export async function readRoleFields(
  body: Record<string, unknown>,
  partial: boolean
): Promise<{ values: { title?: string; description?: string | null; departmentId?: number | null; incumbentId?: number | null } } | { error: string }> {
  const values: { title?: string; description?: string | null; departmentId?: number | null; incumbentId?: number | null } = {};
  if (!partial || body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 200) return { error: "Title is required (up to 200 characters)" };
    values.title = title;
  }
  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") return { error: "Invalid description" };
    const d = typeof body.description === "string" ? body.description.trim() : "";
    if (d.length > 2000) return { error: "Description is too long" };
    values.description = d || null;
  }
  if (body.departmentId !== undefined) {
    if (body.departmentId === null || body.departmentId === "") {
      values.departmentId = null;
    } else {
      const id = Number(body.departmentId);
      const [dep] = Number.isInteger(id) ? await db.select({ id: departments.id }).from(departments).where(eq(departments.id, id)) : [];
      if (!dep) return { error: "Department not found" };
      values.departmentId = id;
    }
  }
  if (body.incumbentId !== undefined) {
    if (body.incumbentId === null || body.incumbentId === "") {
      values.incumbentId = null;
    } else {
      const id = Number(body.incumbentId);
      const [emp] = Number.isInteger(id)
        ? await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, id), isNull(employees.deactivatedAt)))
        : [];
      if (!emp) return { error: "Incumbent not found" };
      values.incumbentId = id;
    }
  }
  return { values };
}

