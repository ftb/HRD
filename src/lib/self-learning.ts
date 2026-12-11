// Initiatives of a plan: the four categories and, for self-learning, the resource to read, watch or listen to.

export const GOAL_CATEGORIES = ["experiential_70", "social_20", "formal_10", "self_learning"] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

export const RESOURCE_TYPES = ["book", "film", "video", "podcast"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const isGoalCategory = (v: unknown): v is GoalCategory => typeof v === "string" && (GOAL_CATEGORIES as readonly string[]).includes(v);
export const isResourceType = (v: unknown): v is ResourceType => typeof v === "string" && (RESOURCE_TYPES as readonly string[]).includes(v);

export const MAX_RESOURCE_CREATOR = 300;
export const MAX_RESOURCE_URL = 2000;

export type GoalProblem =
  | "category_invalid"
  | "resource_type_required"
  | "resource_type_invalid"
  | "resource_url_invalid"
  | "resource_too_long";

export const GOAL_PROBLEM_MESSAGES: Record<GoalProblem, string> = {
  category_invalid: "Unknown category (use experiential_70, social_20, formal_10 or self_learning).",
  resource_type_required: "A self-learning initiative needs the type of resource (book, film, video or podcast).",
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

export interface GoalResourceFields {
  resourceType: ResourceType | null;
  resourceCreator: string | null;
  resourceUrl: string | null;
}

/**
 * Checks the category and the resource of an initiative and returns the resource columns to store: a self-learning
 * initiative keeps its type, author/channel and link (the last two optional, empty means none); any other
 * category stores none, whatever was sent.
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
  if (input.resourceType === undefined || input.resourceType === null || input.resourceType === "") {
    return { problem: "resource_type_required" };
  }
  if (!isResourceType(input.resourceType)) return { problem: "resource_type_invalid" };
  const creator = typeof input.resourceCreator === "string" ? input.resourceCreator.trim() : "";
  const url = typeof input.resourceUrl === "string" ? input.resourceUrl.trim() : "";
  if (creator.length > MAX_RESOURCE_CREATOR || url.length > MAX_RESOURCE_URL) return { problem: "resource_too_long" };
  if (url !== "" && !isWebUrl(url)) return { problem: "resource_url_invalid" };
  return { resource: { resourceType: input.resourceType, resourceCreator: creator || null, resourceUrl: url || null } };
}
