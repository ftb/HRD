// Active switch and validity dates of the catalog entries (career blueprints, courses, competencies, target roles).
// An entry is in use only while it is active and today (UTC) lies between its start and end day, both optional.
// Entries that are not in use stay visible to administrators, HR and HR Development, who cannot pick them for
// new choices; everybody else does not see them.

import { isIsoDate } from "@/lib/plan-dates";
import { isPrivilegedRole } from "@/lib/roles";

/** Where an entry stands today: `in_use`, `inactive` (the switch is off), `scheduled` (starts later) or `expired` (ended). */
export type CatalogValidityStatus = "in_use" | "inactive" | "scheduled" | "expired";

/** The fields every catalog table has for validity: the switch and the optional first and last day (`YYYY-MM-DD`). */
export interface CatalogValidity {
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
}

/** The `code` of the 409 answer when something new is built on an entry that is not in use. */
export const NOT_IN_USE_CODE = "catalog_item_not_in_use";

/** Today as `YYYY-MM-DD` in UTC (`now` is for the tests): the day validity is judged on. */
export const utcToday = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** Why an entry is or is not in use today. The switch wins over the dates. */
export function catalogStatus(item: CatalogValidity, today: string = utcToday()): CatalogValidityStatus {
  if (!item.active) return "inactive";
  if (item.validFrom && item.validFrom > today) return "scheduled";
  if (item.validTo && item.validTo < today) return "expired";
  return "in_use";
}

/** True when the entry is in use today (see catalogStatus). */
export const isInUse = (item: CatalogValidity, today: string = utcToday()): boolean => catalogStatus(item, today) === "in_use";

/** The row as the API returns it: the stored fields plus the status for today. */
export function withValidity<T extends CatalogValidity>(item: T, today: string = utcToday()): T & { validityStatus: CatalogValidityStatus; inUse: boolean } {
  const validityStatus = catalogStatus(item, today);
  return { ...item, validityStatus, inUse: validityStatus === "in_use" };
}

/** What can be wrong with the validity fields of a request; the value is also the `code` of the 400 answer. */
export type ValidityProblem = "active_invalid" | "from_invalid" | "to_invalid" | "to_before_from";

/** The English message of each ValidityProblem. */
export const VALIDITY_MESSAGES: Record<ValidityProblem, string> = {
  active_invalid: "active must be true or false.",
  from_invalid: "The start date must be a valid date (YYYY-MM-DD).",
  to_invalid: "The end date must be a valid date (YYYY-MM-DD).",
  to_before_from: "The end date cannot be before the start date.",
};

// A date sent as null or "" means "clear it".
const blank = (v: unknown) => v === null || v === "";

/**
 * Reads the optional fields active, validFrom and validTo of a request body (null or "" clears a date). `current` is
 * the stored row, used to check the dates together when only one of them is sent. Returns the changes to store, or
 * the first problem.
 */
export function parseValidity(
  body: Record<string, unknown>,
  current: Pick<CatalogValidity, "validFrom" | "validTo"> = { validFrom: null, validTo: null }
): { ok: true; changes: Partial<CatalogValidity> } | { ok: false; problem: ValidityProblem; message: string } {
  const fail = (problem: ValidityProblem) => ({ ok: false as const, problem, message: VALIDITY_MESSAGES[problem] });
  const changes: Partial<CatalogValidity> = {};

  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") return fail("active_invalid");
    changes.active = body.active;
  }
  if (body.validFrom !== undefined) {
    if (blank(body.validFrom)) changes.validFrom = null;
    else if (isIsoDate(body.validFrom)) changes.validFrom = body.validFrom;
    else return fail("from_invalid");
  }
  if (body.validTo !== undefined) {
    if (blank(body.validTo)) changes.validTo = null;
    else if (isIsoDate(body.validTo)) changes.validTo = body.validTo;
    else return fail("to_invalid");
  }

  const from = "validFrom" in changes ? changes.validFrom : current.validFrom;
  const to = "validTo" in changes ? changes.validTo : current.validTo;
  if (from && to && to < from) return fail("to_before_from");
  return { ok: true, changes };
}

/**
 * The entries a person may see: those not in use only for administrators, HR and HR Development (the privileged
 * roles), who get them with their status; everybody else gets only the ones in use. Adds `validityStatus` and `inUse`.
 */
export function visibleCatalogItems<T extends CatalogValidity>(items: T[], role: string | undefined | null, today: string = utcToday()) {
  const all = items.map((item) => withValidity(item, today));
  return isPrivilegedRole(role) ? all : all.filter((item) => item.inUse);
}
