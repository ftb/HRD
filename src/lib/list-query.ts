/** Largest page a list endpoint returns. */
export const MAX_PAGE_SIZE = 100;

/** Longest search text taken into account. */
export const MAX_SEARCH_LENGTH = 100;

export interface PageRequest {
  /** Rows to return; `null` when the caller did not ask for pages (the whole list, as before). */
  limit: number | null;
  offset: number;
}

/**
 * Reads `limit` and `offset` from a query string. Without `limit` the whole list is wanted (`limit: null`); `limit` is
 * a whole number from 1 to MAX_PAGE_SIZE and `offset` a whole number from 0, otherwise the answer is `{ problem }`.
 */
export function parsePage(params: URLSearchParams): PageRequest | { problem: string } {
  const rawLimit = params.get("limit");
  const rawOffset = params.get("offset");
  let limit: number | null = null;
  if (rawLimit !== null && rawLimit !== "") {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) return { problem: `limit must be a whole number from 1 to ${MAX_PAGE_SIZE}` };
  }
  let offset = 0;
  if (rawOffset !== null && rawOffset !== "") {
    offset = Number(rawOffset);
    if (!Number.isInteger(offset) || offset < 0) return { problem: "offset must be a whole number, 0 or more" };
  }
  return { limit, offset };
}

/** The search text, trimmed and cut to MAX_SEARCH_LENGTH; empty when there is none. */
export function parseSearch(params: URLSearchParams, name = "search"): string {
  return (params.get(name) ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
}

/** A LIKE pattern that finds `text` anywhere (`%`, `_` and `\` in it are matched literally). */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
