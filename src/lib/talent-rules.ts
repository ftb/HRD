/**
 * Talent management rules that need no database: the 3x3 scales, the 9-box position, the flight-risk priority,
 * the succession readiness and the on/off switches of the optional parts.
 */

/**
 * A rating on the 3-point scale (1 low, 3 high) used for performance, potential, flight risk and loss impact.
 */
export type Level = 1 | 2 | 3;

/**
 * The levels in ascending order.
 */
export const LEVELS: readonly Level[] = [1, 2, 3];

/** The optional parts. Both are off until an administrator switches them on (Administration > settings). */
export const FEATURE_POOLS_KEY = "feature_talent_pools";
/**
 * Setting key of the succession planning switch (stored as text, "true" = on).
 */
export const FEATURE_SUCCESSION_KEY = "feature_succession";
/**
 * One of the optional parts of talent management.
 */
export type TalentFeature = "pools" | "succession";
/**
 * The setting key of each optional part.
 */
export const FEATURE_KEYS: Record<TalentFeature, string> = { pools: FEATURE_POOLS_KEY, succession: FEATURE_SUCCESSION_KEY };

/**
 * Whether each optional part is on.
 */
export type TalentFeatures = Record<TalentFeature, boolean>;

/** Settings are stored as text: only the exact word "true" switches a part on. */
export function featuresFromSettings(settings: Record<string, string | undefined>): TalentFeatures {
  return {
    pools: settings[FEATURE_POOLS_KEY] === "true",
    succession: settings[FEATURE_SUCCESSION_KEY] === "true",
  };
}

/** 1, 2 or 3 as a number or a numeric string; anything else is not a level. */
export function parseLevel(value: unknown): Level | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return n === 1 || n === 2 || n === 3 ? n : null;
}

/**
 * The four ratings of a person; null means not rated yet.
 */
export type Ratings = {
  performance: Level | null;
  potential: Level | null;
  flightRisk: Level | null;
  lossImpact: Level | null;
};

/**
 * Longest note accepted with a rating, in characters.
 */
export const MAX_NOTES_LENGTH = 2000;

/**
 * The ratings as they are stored: the four levels plus an optional free-text note (null when empty).
 */
export type RatingsInput = Ratings & { notes: string | null };

/**
 * Reads the body of a rating: each of the four values is empty (null / "" / missing) or 1-3; at least one must be set.
 * Returns the clean values or the name of the first invalid field.
 */
export function parseRatings(body: unknown): { value: RatingsInput } | { error: "invalid_level" | "invalid_notes" | "empty" } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const read = (v: unknown): Level | null | undefined => {
    if (v === undefined || v === null || v === "") return null;
    const level = parseLevel(v);
    return level === null ? undefined : level;
  };
  const performance = read(b.performance);
  const potential = read(b.potential);
  const flightRisk = read(b.flightRisk);
  const lossImpact = read(b.lossImpact);
  if (performance === undefined || potential === undefined || flightRisk === undefined || lossImpact === undefined) {
    return { error: "invalid_level" };
  }
  let notes: string | null = null;
  if (b.notes !== undefined && b.notes !== null) {
    if (typeof b.notes !== "string" || b.notes.length > MAX_NOTES_LENGTH) return { error: "invalid_notes" };
    notes = b.notes.trim() === "" ? null : b.notes.trim();
  }
  if (performance === null && potential === null && flightRisk === null && lossImpact === null && notes === null) {
    return { error: "empty" };
  }
  return { value: { performance, potential, flightRisk, lossImpact, notes } };
}

/**
 * Position in the 9-box: potential is the vertical axis (3 = top), performance the horizontal one (3 = right).
 * Only a person rated on both is in the grid.
 */
export type BoxKey = `${Level}${Level}`; // potential then performance, e.g. "33" = top right

/**
 * The 9-box position of a person, or null while performance or potential is missing (only a person rated on both is in the grid).
 */
export function boxOf(r: Pick<Ratings, "performance" | "potential">): BoxKey | null {
  if (r.performance === null || r.potential === null) return null;
  return `${r.potential}${r.performance}` as BoxKey;
}

/** Rows from top to bottom (high potential first), the way the grid is drawn. */
export const BOX_ROWS: readonly Level[] = [3, 2, 1];

/**
 * The nine boxes in drawing order: top row first, left to right.
 */
export const BOX_KEYS: readonly BoxKey[] = BOX_ROWS.flatMap((p) => LEVELS.map((f) => `${p}${f}` as BoxKey));

/** Top right and the two boxes next to it: the people to hold on to and to develop first. */
export function isTopTalent(box: BoxKey | null): boolean {
  return box === "33" || box === "32" || box === "23";
}

/** Bottom left box: low performance and low potential. */
export function isLowBox(box: BoxKey | null): boolean {
  return box === "11";
}

/**
 * Flight-risk priority derived from the risk and impact ratings (see riskLevel).
 */
export type RiskLevel = "high" | "medium" | "low";

/** Impact of losing the person is taken as medium while it is not filled in. */
export function riskScore(r: Pick<Ratings, "flightRisk" | "lossImpact">): number | null {
  if (r.flightRisk === null) return null;
  return r.flightRisk * (r.lossImpact ?? 2);
}

/** high: a 6 or more out of 9 (e.g. high risk and medium impact); medium: 3-5; low: below. */
export function riskLevel(r: Pick<Ratings, "flightRisk" | "lossImpact">): RiskLevel | null {
  const score = riskScore(r);
  if (score === null) return null;
  return score >= 6 ? "high" : score >= 3 ? "medium" : "low";
}

/** Most worrying first (score, then the risk itself); people without a risk rating go last. */
export function compareRisk(a: Ratings, b: Ratings): number {
  const sa = riskScore(a);
  const sb = riskScore(b);
  if (sa === null && sb === null) return 0;
  if (sa === null) return 1;
  if (sb === null) return -1;
  return sb - sa || (b.flightRisk ?? 0) - (a.flightRisk ?? 0);
}

/**
 * How soon a successor could take the role, from soonest to latest.
 */
export const READINESS = ["ready_now", "1_2_years", "3_plus_years"] as const;
/**
 * One of READINESS: `ready_now`, `1_2_years` or `3_plus_years`.
 */
export type Readiness = (typeof READINESS)[number];

/**
 * The value as a Readiness when it is one of READINESS, otherwise null.
 */
export function parseReadiness(value: unknown): Readiness | null {
  return typeof value === "string" && (READINESS as readonly string[]).includes(value) ? (value as Readiness) : null;
}

/** Ready now first, then the longer horizons. */
export function compareReadiness(a: Readiness, b: Readiness): number {
  return READINESS.indexOf(a) - READINESS.indexOf(b);
}

/**
 * How well a role is covered by its named successors (see coverageOf).
 */
export type Coverage = "covered" | "partial" | "none";

/** covered: someone can take over now; partial: successors exist but none is ready; none: no successor named. */
export function coverageOf(readiness: readonly Readiness[]): Coverage {
  if (readiness.includes("ready_now")) return "covered";
  return readiness.length > 0 ? "partial" : "none";
}
