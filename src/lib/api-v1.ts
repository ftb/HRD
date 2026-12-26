import { NextResponse } from "next/server";
import { employees, developmentPlans, planGoals, planKeyResults, planObjectives, trainingCourses, competencies } from "@/db/schema";

/**
 * Shapes of the public API (/api/v1): the lists are paged by id, and every resource lists the fields it exposes one by
 * one, so a column added to the database later never reaches the outside by accident. Personal assessments (strengths,
 * areas for growth, evidence notes, review comments), the CV, the contact data other than the work email, and anything
 * about sign-in are deliberately left out.
 */

/** Page size when `limit` is missing, and the most a page can hold. */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** What can be wrong with the paging parameters. */
export type PageProblem = "limit_invalid" | "after_invalid";

/** The message of each PageProblem. */
export const PAGE_PROBLEM_MESSAGES: Record<PageProblem, string> = {
  limit_invalid: `limit must be a whole number from 1 to ${MAX_PAGE_SIZE}`,
  after_invalid: "after must be a positive whole number (the id of the last item of the previous page)",
};

/** Checked paging parameters: at most `limit` items with an id greater than `after`. */
export interface PageParams {
  limit: number;
  after: number;
}

/** Reads `limit` (1-200, default 50) and `after` (an id, default 0) from the query string. */
export function parsePage(params: URLSearchParams): PageParams | { problem: PageProblem } {
  const rawLimit = params.get("limit");
  const rawAfter = params.get("after");
  let limit = DEFAULT_PAGE_SIZE;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit)) return { problem: "limit_invalid" };
    limit = Number(rawLimit);
    if (limit < 1 || limit > MAX_PAGE_SIZE) return { problem: "limit_invalid" };
  }
  let after = 0;
  if (rawAfter !== null) {
    if (!/^\d+$/.test(rawAfter) || Number(rawAfter) < 1) return { problem: "after_invalid" };
    after = Number(rawAfter);
  }
  return { limit, after };
}

/** A 400 answer for a paging problem. */
export const pageProblemResponse = (problem: PageProblem) =>
  NextResponse.json({ error: PAGE_PROBLEM_MESSAGES[problem], code: problem }, { status: 400 });

/**
 * The list envelope. Pass the rows of one page fetched with `limit + 1` rows asked: the extra row only tells that there is
 * a next page and is not returned. `nextAfter` is the value to send as `after` for the next page, null at the end.
 */
export function pageOf<T extends { id: number }>(rows: T[], limit: number) {
  const more = rows.length > limit;
  const data = more ? rows.slice(0, limit) : rows;
  return { data, page: { limit, nextAfter: more ? data[data.length - 1].id : null } };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** A person: identity, position and reporting line. */
export function employeeResource(
  e: Pick<typeof employees.$inferSelect, "id" | "name" | "email" | "title" | "level" | "role" | "status" | "departmentId" | "managerId" | "hireDate" | "scimExternalId" | "deactivatedAt" | "createdAt" | "updatedAt">,
  departmentName: string | null
) {
  return {
    id: e.id,
    name: e.name,
    email: e.email,
    title: e.title,
    level: e.level,
    role: e.role,
    status: e.status,
    active: e.deactivatedAt === null,
    departmentId: e.departmentId,
    department: departmentName,
    managerId: e.managerId,
    hireDate: e.hireDate,
    externalId: e.scimExternalId,
    createdAt: iso(e.createdAt),
    updatedAt: iso(e.updatedAt),
  };
}

/** The columns employeeResource needs. */
export const employeeColumns = {
  id: employees.id,
  name: employees.name,
  email: employees.email,
  title: employees.title,
  level: employees.level,
  role: employees.role,
  status: employees.status,
  departmentId: employees.departmentId,
  managerId: employees.managerId,
  hireDate: employees.hireDate,
  scimExternalId: employees.scimExternalId,
  deactivatedAt: employees.deactivatedAt,
  createdAt: employees.createdAt,
  updatedAt: employees.updatedAt,
};

/** The columns planResource needs. */
export const planColumns = {
  id: developmentPlans.id,
  employeeId: developmentPlans.employeeId,
  employeeName: employees.name,
  title: developmentPlans.title,
  period: developmentPlans.period,
  targetRole: developmentPlans.targetRole,
  status: developmentPlans.status,
  priority: developmentPlans.priority,
  budgetAllocated: developmentPlans.budgetAllocated,
  budgetSpent: developmentPlans.budgetSpent,
  completionPercentage: developmentPlans.completionPercentage,
  startDate: developmentPlans.startDate,
  targetCompletionDate: developmentPlans.targetCompletionDate,
  managerSignoff: developmentPlans.managerSignoff,
  employeeSignoff: developmentPlans.employeeSignoff,
  createdAt: developmentPlans.createdAt,
  updatedAt: developmentPlans.updatedAt,
};

/** The summary of a plan (no goals, no personal assessment). */
export function planResource(p: {
  id: number;
  employeeId: number;
  employeeName: string;
  title: string;
  period: string;
  targetRole: string;
  status: string;
  priority: string;
  budgetAllocated: number;
  budgetSpent: number;
  completionPercentage: number;
  startDate: string | null;
  targetCompletionDate: string | null;
  managerSignoff: boolean;
  employeeSignoff: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: p.id,
    employeeId: p.employeeId,
    employeeName: p.employeeName,
    title: p.title,
    period: p.period,
    targetRole: p.targetRole,
    status: p.status,
    priority: p.priority,
    budget: { allocated: p.budgetAllocated, spent: p.budgetSpent },
    completionPercentage: p.completionPercentage,
    startDate: p.startDate,
    targetCompletionDate: p.targetCompletionDate,
    signatures: { manager: p.managerSignoff, employee: p.employeeSignoff },
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
  };
}

/** A goal (initiative) of a plan, without the evidence notes. */
export function goalResource(g: typeof planGoals.$inferSelect) {
  return {
    id: g.id,
    title: g.title,
    category: g.frameworkCategory,
    description: g.description,
    targetDate: g.targetDate,
    status: g.status,
    priority: g.priority,
    estimatedHours: g.estimatedHours,
    cost: g.cost,
    keyResultId: g.keyResultId,
  };
}

/** An objective with its key results. */
export function objectiveResource(o: typeof planObjectives.$inferSelect, keyResults: (typeof planKeyResults.$inferSelect)[]) {
  return {
    id: o.id,
    title: o.title,
    description: o.description,
    keyResults: keyResults.map((k) => ({
      id: k.id,
      title: k.title,
      unit: k.unit,
      startValue: k.startValue,
      targetValue: k.targetValue,
      currentValue: k.currentValue,
    })),
  };
}

/** A competency of the catalog. */
export function competencyResource(c: typeof competencies.$inferSelect) {
  return { id: c.id, name: c.name, category: c.category, description: c.description, benchmarks: c.benchmarks, validFrom: c.validFrom, validTo: c.validTo };
}

/** A training course of the catalog. */
export function courseResource(c: typeof trainingCourses.$inferSelect) {
  return {
    id: c.id,
    title: c.title,
    provider: c.provider,
    category: c.category,
    frameworkCategory: c.frameworkCategory,
    durationHours: c.durationHours,
    cost: c.cost,
    level: c.level,
    description: c.description,
    skillsCovered: c.skillsCovered,
    certificationOffered: c.certificationOffered,
    url: c.url,
    validFrom: c.validFrom,
    validTo: c.validTo,
  };
}
