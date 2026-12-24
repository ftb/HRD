import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, potentialAssessments, systemSettings, talentAssessments } from "@/db/schema";
import { SessionData } from "@/lib/session";
import { isPrivilegedRole } from "@/lib/auth-check";
import type { TalentPerson } from "@/types/talent";
import {
  boxOf,
  FEATURE_KEYS,
  featuresFromSettings,
  riskLevel,
  type TalentFeature,
  type TalentFeatures,
} from "@/lib/talent-rules";

export type { TalentPerson, TalentRatings } from "@/types/talent";

/**
 * Reads which parts of the talent area (9-box, retention, succession, ...) are switched on in the settings.
 */
export async function loadFeatures(): Promise<TalentFeatures> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, Object.values(FEATURE_KEYS)));
  return featuresFromSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

/** null when the part is on; otherwise the 404 to return (the part does not exist while it is switched off). */
export async function featureOffResponse(feature: TalentFeature): Promise<NextResponse | null> {
  const features = await loadFeatures();
  if (features[feature]) return null;
  return NextResponse.json({ error: "This feature is not enabled", code: "feature_disabled" }, { status: 404 });
}

/** Pools and succession plans are for HR and administrators only: 403 for anyone else. */
export function privilegedOnly(session: SessionData): NextResponse | null {
  return isPrivilegedRole(session.role) ? null : NextResponse.json({ error: "Forbidden: administrators and HR only" }, { status: 403 });
}

type Scope = { kind: "all" } | { kind: "team"; managerId: number } | { kind: "ids"; ids: number[] };

/**
 * People with their talent ratings. Only active people (the identity provider has not switched them off).
 * The caller decides the scope: everybody, the direct reports of a manager, or a given list (pool members, successors).
 */
export async function loadTalentPeople(scope: Scope): Promise<TalentPerson[]> {
  if (scope.kind === "ids" && scope.ids.length === 0) return [];
  const where =
    scope.kind === "all"
      ? isNull(employees.deactivatedAt)
      : scope.kind === "team"
        ? and(isNull(employees.deactivatedAt), eq(employees.managerId, scope.managerId))
        : and(isNull(employees.deactivatedAt), inArray(employees.id, scope.ids));

  const rows = await db
    .select({
      id: employees.id,
      name: employees.name,
      title: employees.title,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      avatarUrl: employees.avatarUrl,
      managerId: employees.managerId,
    })
    .from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .where(where)
    .orderBy(employees.name);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [ratings, files] = await Promise.all([
    db.select().from(talentAssessments).where(inArray(talentAssessments.employeeId, ids)),
    db.select({ employeeId: potentialAssessments.employeeId }).from(potentialAssessments).where(inArray(potentialAssessments.employeeId, ids)),
  ]);
  const ratingOf = new Map(ratings.map((r) => [r.employeeId, r]));
  const withFile = new Set(files.map((f) => f.employeeId));

  return rows.map((r) => {
    const a = ratingOf.get(r.id);
    const values = {
      performance: (a?.performance ?? null) as 1 | 2 | 3 | null,
      potential: (a?.potential ?? null) as 1 | 2 | 3 | null,
      flightRisk: (a?.flightRisk ?? null) as 1 | 2 | 3 | null,
      lossImpact: (a?.lossImpact ?? null) as 1 | 2 | 3 | null,
    };
    return {
      ...r,
      hasPotentialFile: withFile.has(r.id),
      ratings: a
        ? { ...values, notes: a.notes, updatedAt: a.updatedAt.toISOString(), updatedBy: a.updatedBy }
        : null,
      box: boxOf(values),
      risk: a ? riskLevel(values) : null,
    };
  });
}
