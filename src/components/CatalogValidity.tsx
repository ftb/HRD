"use client";

import React from "react";
import { useApp } from "@/context/AppContext";
import { catalogStatus, type CatalogValidity } from "@/lib/catalog-validity";

// Active switch and validity dates of the catalog entries: the badge in the lists, the fields of the edit forms and
// the filter of the lists (see src/lib/catalog-validity.ts for the rule).

/**
 * The validity fields of an edit form: the on/off switch and the two optional days (YYYY-MM-DD, empty = no limit).
 */
export type ValidityFormValue = { active: boolean; validFrom: string; validTo: string };
/** The filter of the catalog lists: everything, only entries in use, or only those not in use. */
export type ValidityFilterValue = "all" | "in_use" | "not_in_use";

/** Validity of a new entry: active, no dates. */
export const EMPTY_VALIDITY: ValidityFormValue = { active: true, validFrom: "", validTo: "" };

/** The form value of an existing entry (entries without the fields count as active, without dates). */
export const validityOf = (item: { active?: boolean; validFrom?: string | null; validTo?: string | null }): ValidityFormValue => ({
  active: item.active !== false,
  validFrom: item.validFrom ?? "",
  validTo: item.validTo ?? "",
});

/** The fields to send with a create or update request (an empty date clears it). */
export const validityPayload = (v: ValidityFormValue) => ({ active: v.active, validFrom: v.validFrom || null, validTo: v.validTo || null });

/** The status as the server worked it out, or computed here for a row that came without it. */
const statusOf = (item: { active?: boolean; validFrom?: string | null; validTo?: string | null; validityStatus?: string }) =>
  (item.validityStatus as ReturnType<typeof catalogStatus> | undefined) ??
  catalogStatus({ active: item.active !== false, validFrom: item.validFrom ?? null, validTo: item.validTo ?? null } as CatalogValidity);

/** Whether the entry is inactive, not yet valid or expired (see catalogStatus in src/lib/catalog-validity.ts). */
export const isNotInUse = (item: Parameters<typeof statusOf>[0]) => statusOf(item) !== "in_use";

/** Whether the entry passes the list filter. */
export const matchesValidityFilter = (item: Parameters<typeof statusOf>[0], filter: ValidityFilterValue) =>
  filter === "all" || (filter === "in_use") === !isNotInUse(item);

/** A small label for an entry that is not in use (nothing for one that is), with its validity days. */
export function ValidityBadge({ item, testId }: { item: Parameters<typeof statusOf>[0]; testId?: string }) {
  const { t } = useApp();
  const status = statusOf(item);
  if (status === "in_use") return null;
  const label = { inactive: t.validityInactive, scheduled: t.validityScheduled, expired: t.validityExpired }[status];
  return (
    <span
      data-testid={testId ?? "validity-badge"}
      data-status={status}
      title={t.validityHint}
      className="ml-2 inline-block align-middle px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase tracking-wide"
    >
      {label}
    </span>
  );
}

/** Switch and the two optional dates, for the edit forms. */
export function ValidityFields({ value, onChange }: { value: ValidityFormValue; onChange: (next: ValidityFormValue) => void }) {
  const { t } = useApp();
  return (
    <fieldset data-testid="validity-fields" className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
      <label className="flex items-center gap-2 font-semibold text-slate-700">
        <input
          type="checkbox"
          data-testid="validity-active"
          checked={value.active}
          onChange={(e) => onChange({ ...value, active: e.target.checked })}
          className="h-4 w-4 rounded border-slate-300"
        />
        {t.validityActiveSwitch}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block font-semibold text-slate-600 mb-1">{t.validityFrom}</span>
          <input
            type="date"
            data-testid="validity-from"
            value={value.validFrom}
            onChange={(e) => onChange({ ...value, validFrom: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900"
          />
        </label>
        <label className="block">
          <span className="block font-semibold text-slate-600 mb-1">{t.validityTo}</span>
          <input
            type="date"
            data-testid="validity-to"
            value={value.validTo}
            min={value.validFrom || undefined}
            onChange={(e) => onChange({ ...value, validTo: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900"
          />
        </label>
      </div>
      <p className="text-slate-500">{t.validityHint}</p>
    </fieldset>
  );
}

/** Selector of the lists: all / in use / not in use. */
export function ValidityFilter({ value, onChange }: { value: ValidityFilterValue; onChange: (next: ValidityFilterValue) => void }) {
  const { t } = useApp();
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="font-semibold text-slate-600">{t.validityFilterLabel}</span>
      <select
        data-testid="validity-filter"
        value={value}
        onChange={(e) => onChange(e.target.value as ValidityFilterValue)}
        className="px-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900"
      >
        <option value="all">{t.validityFilterAll}</option>
        <option value="in_use">{t.validityFilterInUse}</option>
        <option value="not_in_use">{t.validityFilterNotInUse}</option>
      </select>
    </label>
  );
}
