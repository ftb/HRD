import type { BoxKey, Coverage, Readiness, RiskLevel } from "@/lib/talent-rules";

export type TalentRatings = {
  performance: number | null;
  potential: number | null;
  flightRisk: number | null;
  lossImpact: number | null;
  notes: string | null;
  updatedAt: string;
  updatedBy: number | null;
};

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

export type TalentFeaturesState = { pools: boolean; succession: boolean };

export type TalentPool = { id: number; name: string; description: string | null; members: TalentPerson[] };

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
