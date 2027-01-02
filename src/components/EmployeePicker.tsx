"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { discardBody } from "@/lib/http";
import { Search, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { Employee } from "@/types";

const MAX_RESULTS = 8;
const SEARCH_DELAY_MS = 250;

interface EmployeePickerProps {
  value: Employee | null;
  onChange: (employee: Employee | null) => void;
  id?: string;
  /** Takes the keyboard focus when the dialog opens: only for a picker that is the first field. */
  autoFocus?: boolean;
}

/**
 * Search box to pick one person out of a long directory: type part of a name, email, job title or department and pick
 * from the first matches (arrow keys and Enter work too). The search is done by the server (GET /api/employees, people
 * switched off by the identity provider left out), so the directory is never loaded whole. Once picked, the person is
 * shown with a "Change" button. For the privileged roles, like the directory itself.
 */
export function EmployeePicker({ value, onChange, id, autoFocus = false }: EmployeePickerProps) {
  const { t } = useApp();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const [matches, setMatches] = useState<{ shown: Employee[]; total: number }>({ shown: [], total: 0 });
  const [loading, setLoading] = useState(true);
  // Enter pressed before the answer to the latest search arrived: the first match is taken as soon as it does
  const enterWhenReady = useRef(false);
  const settledQuery = useRef(""); // the text the list on screen answers

  // Search as the person types (after a short pause); the answer of an older search never replaces a newer one
  useEffect(() => {
    if (value) return;
    let current = true;
    const timer = setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({ limit: String(MAX_RESULTS), activeOnly: "1" });
          if (query.trim()) params.set("search", query.trim());
          const asked = query.trim();
          const res = await fetch(`/api/employees?${params}`);
          if (!current) {
            await discardBody(res);
            return;
          }
          settledQuery.current = asked;
          if (res.ok) {
            const shown = (await res.json()) as Employee[];
            if (current) {
              setMatches({ shown, total: Number(res.headers.get("x-total-count") ?? shown.length) });
              if (enterWhenReady.current && shown[0]) {
                enterWhenReady.current = false;
                onChange(shown[0]);
                setQuery("");
                setOpen(false);
              }
            }
          } else {
            setMatches({ shown: [], total: 0 });
          }
        } catch {
          if (current) setMatches({ shown: [], total: 0 });
        } finally {
          if (current) setLoading(false);
        }
      },
      query ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // onChange is the parent's setter; it does not have to restart the search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, value]);

  const choose = (e: Employee) => {
    onChange(e);
    setQuery("");
    setOpen(false);
  };

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800" data-testid="plan-employee-selected">
        <div className="min-w-0 text-sm">
          <div className="font-semibold text-slate-900 truncate">{value.name}</div>
          <div className="text-xs text-slate-500 truncate">
            {value.title}
            {value.departmentName ? ` · ${value.departmentName}` : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
          data-testid="plan-employee-change"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          {t.npEmployeeChange}
        </button>
      </div>
    );
  }

  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
      <input
        id={id}
        data-testid="plan-employee-search"
        data-autofocus={autoFocus ? "" : undefined}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches.shown[active] ? optionId(active) : undefined}
        autoComplete="off"
        placeholder={t.npEmployeeSearch}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, matches.shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && query.trim() !== settledQuery.current) {
            e.preventDefault();
            enterWhenReady.current = true; // the list on screen is for an older text
          } else if (e.key === "Enter" && open && matches.shown[active]) {
            e.preventDefault();
            choose(matches.shown[active]);
          } else if (e.key === "Escape" && open) {
            // closes the list only; a second Escape closes the dialog
            e.preventDefault();
            setOpen(false);
          }
        }}
        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          tabIndex={-1} // a scrolling list is a tab stop in Chrome, and it disappears when the input loses focus
          className="absolute z-10 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:bg-gray-800 shadow-lg py-1"
        >
          {!loading && matches.shown.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t.npEmployeeNone}</li>}
          {matches.shown.map((emp, i) => (
            <li
              key={emp.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              data-testid="plan-employee-option"
              // mouse down, not click: the input would lose focus (and close the list) before a click lands
              onMouseDown={(e) => {
                e.preventDefault();
                choose(emp);
              }}
              onMouseEnter={() => setActive(i)}
              className={`px-3 py-2 cursor-pointer text-sm ${i === active ? "bg-indigo-50 dark:bg-indigo-500/10" : ""}`}
            >
              <div className="font-medium text-slate-900">{emp.name}</div>
              <div className="text-xs text-slate-500">
                {emp.title}
                {emp.departmentName ? ` · ${emp.departmentName}` : ""}
              </div>
            </li>
          ))}
          {matches.total > matches.shown.length && (
            <li className="px-3 py-2 text-xs text-slate-500 border-t border-slate-100">{t.npEmployeeMore.replace("{n}", String(matches.shown.length))}</li>
          )}
        </ul>
      )}
    </div>
  );
}
