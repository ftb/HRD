import type { BoxKey, Coverage, Readiness, RiskLevel } from "@/lib/talent-rules";

/** The talent ratings of one person (1-3 scales, any may be empty) and who changed them last. */
export type TalentRatings = {
  performance: number | null;
  potential: number | null;
  flightRisk: number | null;
  lossImpact: number | null;
  notes: string | null;
  updatedAt: string;
  updatedBy: number | null;
};

/**
 * A person in the talent area, with their ratings and the 9-box box and flight risk worked out by the server (null when the ratings are not enough).
 */
export type TalentPerson = {
  id: number;
  name: string;
  title: string;
  departmentId: number | null;
  departmentName: string | null;
  avatarUrl: string | null;
  managerId: number | null;
  hasPotentialFile: boolean;
  ratings: TalentRatings | null;
  box: BoxKey | null;
  risk: RiskLevel | null;
};

/** Which optional parts of the talent area are on. */
export type TalentFeaturesState = { pools: boolean; succession: boolean };

/** A talent pool with its members. */
export type TalentPool = { id: number; name: string; description: string | null; members: TalentPerson[] };

/**
 * A key role with its holder, its successors (and how soon each is ready), how well it is covered and whether the holder is a flight risk.
 */
export type KeyRole = {
  id: number;
  title: string;
  departmentId: number | null;
  departmentName: string | null;
  description: string | null;
  incumbent: TalentPerson | null;
  successors: { person: TalentPerson; readiness: Readiness; notes: string | null }[];
  coverage: Coverage;
  incumbentAtRisk: boolean;
};
