"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Target, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";

/**
 * A key result as the API returns it: values and `progress` (0-100, worked out on the server, see src/lib/okr.ts).
 */
export interface KeyResultItem {
  id: number;
  objectiveId: number;
  title: string;
  unit: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
  progress: number;
}
/** An objective with its key results and its own progress (0-100). */
export interface ObjectiveItem {
  id: number;
  title: string;
  description: string | null;
  progress: number;
  keyResults: KeyResultItem[];
}
/**
 * The answer of /api/plans/:id/okrs: the objectives, the progress of the whole plan and what the caller may do (`canEdit` the structure, `canUpdateValues` of the key results).
 */
export interface OkrData {
  objectives: ObjectiveItem[];
  progress: number;
  canEdit: boolean;
  canUpdateValues: boolean;
}

/** A progress bar, `value` being a percentage. */
function Bar({ value, testId }: { value: number; testId?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" data-testid={testId} data-value={value}>
      <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${value}%` }} />
    </div>
  );
}

/** Classes of the text fields of the panel. */
const inputClass = "w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-hidden";

/** The OKR of a plan: objectives with key results, their progress, and the form to add them. */
export default function PlanOkrPanel({ planId, version, onChanged }: { planId: number; version: number; onChanged: () => void }) {
  const { t } = useApp();
  const [data, setData] = useState<OkrData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingObjective, setAddingObjective] = useState(false);
  const [objectiveForm, setObjectiveForm] = useState({ title: "", description: "" });
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [krForm, setKrForm] = useState({ title: "", unit: "", startValue: "0", targetValue: "" });
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/plans/${planId}/okrs`, { cache: "no-store" });
    if (!res.ok) throw new Error("load");
    setData(await res.json());
  }, [planId]);

  useEffect(() => {
    let current = true;
    fetch(`/api/plans/${planId}/okrs`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((json) => {
        if (current) {
          setData(json);
          setDrafts({});
        }
      })
      .catch(() => current && setError(t.okrLoadError));
    return () => {
      current = false;
    };
  }, [planId, version, t.okrLoadError]);

  const call = async (url: string, method: string, body?: unknown): Promise<boolean> => {
    setError(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.code === "plan_review_required" ? t.planReviewRequired : t.okrSaveError);
      return false;
    }
    await load();
    onChanged();
    return true;
  };

  if (!data) return <p className="py-8 text-center text-sm text-slate-500">{error ?? "…"}</p>;

  const addObjective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await call(`/api/plans/${planId}/okrs`, "POST", objectiveForm)) {
      setObjectiveForm({ title: "", description: "" });
      setAddingObjective(false);
    }
  };
  const addKeyResult = async (e: React.FormEvent, objectiveId: number) => {
    e.preventDefault();
    if (await call(`/api/okrs/${objectiveId}/key-results`, "POST", { title: krForm.title, unit: krForm.unit, startValue: krForm.startValue, targetValue: krForm.targetValue })) {
      setKrForm({ title: "", unit: "", startValue: "0", targetValue: "" });
      setAddingTo(null);
    }
  };
  const saveCurrent = async (k: KeyResultItem) => {
    const draft = drafts[k.id];
    if (draft === undefined || draft.trim() === "" || Number(draft) === k.currentValue) return;
    await call(`/api/key-results/${k.id}`, "PATCH", { currentValue: draft });
  };

  return (
    <div data-testid="okr-panel" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Target className="h-4 w-4 text-indigo-600" /> {t.okrTitle}
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">{t.okrIntro}</p>
        </div>
        {data.canEdit && (
          <button
            type="button"
            data-testid="okr-add-objective"
            onClick={() => setAddingObjective(true)}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> {t.okrAddObjective}
          </button>
        )}
      </div>

      {data.objectives.length > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-semibold text-slate-600">
            <span>{t.okrOverallProgress}</span>
            <span data-testid="okr-progress-value">{data.progress}%</span>
          </div>
          <Bar value={data.progress} testId="okr-progress" />
        </div>
      )}

      {error && (
        <p data-testid="okr-error" className="text-xs font-semibold text-rose-600">
          {error}
        </p>
      )}

      {addingObjective && (
        <form onSubmit={addObjective} className="space-y-3 rounded-xl border border-indigo-200 bg-slate-50 p-4 dark:border-indigo-400/30">
          <div>
            <label htmlFor="okr-objective-title" className="mb-1 block text-xs font-medium text-slate-700">
              {t.okrObjectiveTitle} *
            </label>
            <input id="okr-objective-title" data-testid="okr-objective-title" required maxLength={200} value={objectiveForm.title} onChange={(e) => setObjectiveForm({ ...objectiveForm, title: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="okr-objective-description" className="mb-1 block text-xs font-medium text-slate-700">
              {t.okrObjectiveDescription}
            </label>
            <textarea id="okr-objective-description" rows={2} maxLength={2000} value={objectiveForm.description} onChange={(e) => setObjectiveForm({ ...objectiveForm, description: e.target.value })} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddingObjective(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100">
              {t.okrCancel}
            </button>
            <button type="submit" data-testid="okr-objective-save" className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
              {t.okrSave}
            </button>
          </div>
        </form>
      )}

      {data.objectives.length === 0 && !addingObjective && <p className="py-6 text-center text-sm text-slate-400">{t.okrEmpty}</p>}

      {data.objectives.map((o) => (
        <section key={o.id} data-testid={`okr-objective-${o.id}`} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h5 className="text-sm font-bold text-slate-900">{o.title}</h5>
              {o.description && <p className="mt-0.5 text-xs text-slate-500">{o.description}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs font-bold text-indigo-700" data-testid={`okr-objective-progress-${o.id}`}>
                {o.progress}%
              </span>
              {data.canEdit && (
                <button
                  type="button"
                  aria-label={t.okrDelete}
                  data-testid={`okr-objective-delete-${o.id}`}
                  onClick={() => {
                    if (window.confirm(t.okrDeleteObjectiveConfirm)) void call(`/api/okrs/${o.id}`, "DELETE");
                  }}
                  className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <Bar value={o.progress} />

          <ul className="space-y-3">
            {o.keyResults.map((k) => (
              <li key={k.id} data-testid={`okr-kr-${k.id}`} className="space-y-1.5 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-xs font-semibold text-slate-800 dark:text-slate-100">{k.title}</p>
                  {data.canEdit && (
                    <button
                      type="button"
                      aria-label={t.okrDelete}
                      data-testid={`okr-kr-delete-${k.id}`}
                      onClick={() => void call(`/api/key-results/${k.id}`, "DELETE")}
                      className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <Bar value={k.progress} testId={`okr-kr-progress-${k.id}`} />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {k.startValue} → {k.targetValue} {k.unit}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <label htmlFor={`okr-kr-current-${k.id}`}>{t.okrCurrent}</label>
                    {data.canUpdateValues ? (
                      <input
                        id={`okr-kr-current-${k.id}`}
                        data-testid={`okr-kr-current-${k.id}`}
                        type="number"
                        step="any"
                        value={drafts[k.id] ?? String(k.currentValue)}
                        onChange={(e) => setDrafts({ ...drafts, [k.id]: e.target.value })}
                        onBlur={() => void saveCurrent(k)}
                        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur(), undefined)}
                        className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:bg-gray-800"
                      />
                    ) : (
                      <strong data-testid={`okr-kr-current-${k.id}`}>{k.currentValue}</strong>
                    )}
                    <span>
                      {k.unit} · <strong data-testid={`okr-kr-percent-${k.id}`}>{k.progress}%</strong>
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {data.canEdit &&
            (addingTo === o.id ? (
              <form onSubmit={(e) => addKeyResult(e, o.id)} className="grid grid-cols-2 gap-2 rounded-xl border border-indigo-200 p-3 sm:grid-cols-4 dark:border-indigo-400/30">
                <div className="col-span-2 sm:col-span-4">
                  <label htmlFor={`okr-kr-title-${o.id}`} className="mb-1 block text-xs font-medium text-slate-700">
                    {t.okrKeyResultTitle} *
                  </label>
                  <input id={`okr-kr-title-${o.id}`} data-testid="okr-kr-title" required maxLength={200} value={krForm.title} onChange={(e) => setKrForm({ ...krForm, title: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor={`okr-kr-start-${o.id}`} className="mb-1 block text-xs font-medium text-slate-700">
                    {t.okrStart}
                  </label>
                  <input id={`okr-kr-start-${o.id}`} data-testid="okr-kr-start" type="number" step="any" required value={krForm.startValue} onChange={(e) => setKrForm({ ...krForm, startValue: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor={`okr-kr-target-${o.id}`} className="mb-1 block text-xs font-medium text-slate-700">
                    {t.okrTarget} *
                  </label>
                  <input id={`okr-kr-target-${o.id}`} data-testid="okr-kr-target" type="number" step="any" required value={krForm.targetValue} onChange={(e) => setKrForm({ ...krForm, targetValue: e.target.value })} className={inputClass} />
                </div>
                <div className="col-span-2">
                  <label htmlFor={`okr-kr-unit-${o.id}`} className="mb-1 block text-xs font-medium text-slate-700">
                    {t.okrUnit}
                  </label>
                  <input id={`okr-kr-unit-${o.id}`} data-testid="okr-kr-unit" maxLength={32} value={krForm.unit} onChange={(e) => setKrForm({ ...krForm, unit: e.target.value })} className={inputClass} />
                </div>
                <div className="col-span-2 flex justify-end gap-2 sm:col-span-4">
                  <button type="button" onClick={() => setAddingTo(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100">
                    {t.okrCancel}
                  </button>
                  <button type="submit" data-testid="okr-kr-save" className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                    {t.okrSave}
                  </button>
                </div>
              </form>
            ) : (
              <button type="button" data-testid={`okr-kr-add-${o.id}`} onClick={() => setAddingTo(o.id)} className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline">
                <Plus className="h-3.5 w-3.5" /> {t.okrAddKeyResult}
              </button>
            ))}
        </section>
      ))}
    </div>
  );
}
