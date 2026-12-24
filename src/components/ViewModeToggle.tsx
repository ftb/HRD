"use client";

import React, { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** How a list is shown: cards (`grid`) or rows (`table`). */
export type ViewMode = "grid" | "table";

/**
 * Grid or table for one list, remembered in this browser per list (`storageKey`). Storage can be missing or refuse
 * (private mode): then the choice simply is not remembered.
 */
export function useViewMode(storageKey: string): [ViewMode, (mode: ViewMode) => void] {
  const key = `talentforge_view_${storageKey}`;
  const [mode, setMode] = useState<ViewMode>(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(key) === "table" ? "table" : "grid";
    } catch {
      return "grid";
    }
  });
  const change = (next: ViewMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      /* not remembered */
    }
  };
  return [mode, change];
}

/** The two icons: cards (grid) and table. `testId` prefixes the buttons' test ids (`<testId>-grid`, `<testId>-table`). */
export default function ViewModeToggle({ mode, onChange, testId }: { mode: ViewMode; onChange: (mode: ViewMode) => void; testId: string }) {
  const { t } = useApp();
  const button = (value: ViewMode, label: string, Icon: typeof List) => (
    <button
      type="button"
      data-testid={`${testId}-${value}`}
      aria-pressed={mode === value}
      aria-label={label}
      title={label}
      onClick={() => onChange(value)}
      className={`rounded-lg p-1.5 transition ${
        mode === value ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs" : "text-slate-500 hover:text-slate-800"
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
  return (
    <div role="group" aria-label={t.viewModeLabel} className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1" data-testid={testId}>
      {button("grid", t.viewModeGrid, LayoutGrid)}
      {button("table", t.viewModeTable, List)}
    </div>
  );
}
