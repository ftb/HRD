// Initiatives of a plan: the four categories and, for self-learning, the resource to read, watch or listen to.

/**
 * The categories of an initiative: the 70-20-10 shares (`experiential_70`, `social_20`, `formal_10`) and `self_learning`,
 * which sits outside the shares.
 */
export const GOAL_CATEGORIES = ["experiential_70", "social_20", "formal_10", "self_learning"] as const;
/**
 * One of GOAL_CATEGORIES.
 */
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

/**
 * The kinds of resource a self-learning initiative can point to.
 */
export const RESOURCE_TYPES = ["book", "film", "video", "podcast"] as const;
/**
 * One of RESOURCE_TYPES.
 */
export type ResourceType = (typeof RESOURCE_TYPES)[number];

/**
 * Type guard: the value is one of GOAL_CATEGORIES.
 */
export const isGoalCategory = (v: unknown): v is GoalCategory => typeof v === "string" && (GOAL_CATEGORIES as readonly string[]).includes(v);
/**
 * Type guard: the value is one of RESOURCE_TYPES.
 */
export const isResourceType = (v: unknown): v is ResourceType => typeof v === "string" && (RESOURCE_TYPES as readonly string[]).includes(v);

/**
 * Longest author / channel name accepted for a resource, in characters.
 */
export const MAX_RESOURCE_CREATOR = 300;
/**
 * Longest resource link accepted, in characters.
 */
export const MAX_RESOURCE_URL = 2000;

/**
 * What can be wrong with the category or the resource of an initiative (the `code` of a 400 answer).
 */
export type GoalProblem =
  | "category_invalid"
  | "resource_type_invalid"
  | "resource_url_invalid"
  | "resource_too_long";

/**
 * The message of each GoalProblem, as returned by the API.
 */
export const GOAL_PROBLEM_MESSAGES: Record<GoalProblem, string> = {
  category_invalid: "Unknown category (use experiential_70, social_20, formal_10 or self_learning).",
  resource_type_invalid: "Unknown type of resource (use book, film, video or podcast).",
  resource_url_invalid: "The link must start with http:// or https://.",
  resource_too_long: "The author/channel or the link is too long.",
};

/** A link to a web page: http or https only (never javascript: and the like). */
export function isWebUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The resource columns of a goal as stored; all null for anything but a self-learning initiative.
 */
export interface GoalResourceFields {
  resourceType: ResourceType | null;
  resourceCreator: string | null;
  resourceUrl: string | null;
}

/**
 * Checks the category and the resource of an initiative and returns the resource columns to store: a self-learning
 * initiative keeps its type, author/channel and link, all three optional (empty means none: a plan model may only say
 * "read something" and leave the choice to whoever uses it); any other category stores none, whatever was sent.
 */
export function checkGoalResource(input: {
  frameworkCategory: unknown;
  resourceType?: unknown;
  resourceCreator?: unknown;
  resourceUrl?: unknown;
}): { problem: GoalProblem } | { resource: GoalResourceFields } {
  if (!isGoalCategory(input.frameworkCategory)) return { problem: "category_invalid" };
  if (input.frameworkCategory !== "self_learning") {
    return { resource: { resourceType: null, resourceCreator: null, resourceUrl: null } };
  }
  const hasType = input.resourceType !== undefined && input.resourceType !== null && input.resourceType !== "";
  if (hasType && !isResourceType(input.resourceType)) return { problem: "resource_type_invalid" };
  const creator = typeof input.resourceCreator === "string" ? input.resourceCreator.trim() : "";
  const url = typeof input.resourceUrl === "string" ? input.resourceUrl.trim() : "";
  if (creator.length > MAX_RESOURCE_CREATOR || url.length > MAX_RESOURCE_URL) return { problem: "resource_too_long" };
  if (url !== "" && !isWebUrl(url)) return { problem: "resource_url_invalid" };
  return { resource: { resourceType: hasType ? (input.resourceType as ResourceType) : null, resourceCreator: creator || null, resourceUrl: url || null } };
}

/** A goal of a plan model (career blueprint), as stored in its JSON: the common fields plus the optional resource. */
export type BlueprintGoalCheck =
  | { problem: GoalProblem; index: number }
  | { goals: Record<string, unknown>[] };

/**
 * Checks the goals of a plan model and returns them ready to store. Only the category and the resource are checked
 * (a model has always been free about the rest); a goal without a category is a 70% experiential one. The resource
 * of a self-learning goal is optional, and other categories never keep one.
 */
export function checkBlueprintGoals(goals: unknown): BlueprintGoalCheck {
  if (!Array.isArray(goals)) return { goals: [] };
  const out: Record<string, unknown>[] = [];
  for (let index = 0; index < goals.length; index++) {
    const g = goals[index];
    if (typeof g !== "object" || g === null || Array.isArray(g)) return { problem: "category_invalid", index };
    const { resourceType: _t, resourceCreator: _c, resourceUrl: _u, ...rest } = g as Record<string, unknown>;
    void _t, void _c, void _u;
    const frameworkCategory = (g as Record<string, unknown>).frameworkCategory ?? "experiential_70";
    const checked = checkGoalResource({
      frameworkCategory,
      resourceType: (g as Record<string, unknown>).resourceType,
      resourceCreator: (g as Record<string, unknown>).resourceCreator,
      resourceUrl: (g as Record<string, unknown>).resourceUrl,
    });
    if ("problem" in checked) return { problem: checked.problem, index };
    out.push(frameworkCategory === "self_learning" ? { ...rest, frameworkCategory, ...checked.resource } : { ...rest, frameworkCategory });
  }
  return { goals: out };
}
