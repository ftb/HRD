"use client";

import React, { useMemo, useRef, useState } from "react";
import { isPrivilegedRole } from "@/lib/roles";
import { Employee } from "@/types";
import { useApp } from "@/context/AppContext";
import { EmployeePicker } from "@/components/EmployeePicker";
import { useDialogFocus } from "@/components/useDialogFocus";
import { addMonths } from "@/lib/plan-dates";
import { X, Sparkles, ChevronDown, CheckCircle2 } from "lucide-react";

/** `employees` are the people a plan can be created for; `onPlanCreated` runs after the plan was saved. */
interface CreatePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: Employee[];
  onPlanCreated: () => void;
}

/** A career blueprint as listed by GET /api/admin/blueprints (the fields a new plan starts from). */
interface Blueprint {
  id: number | string;
  name: string;
  targetRole: string;
  departmentName?: string | null;
  careerVision?: string | null;
  strengths?: string | null;
  areasForGrowth?: string | null;
  budgetAllocated?: number | null;
  goals?: Array<Record<string, unknown>>;
  inUse?: boolean;
}

const INPUT =
  "w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden";
const LABEL = "block text-sm font-medium text-slate-700 mb-1";

/**
 * Dialog to create a plan (HR, HR Development, administrators). Only four things are needed: the person, the target role,
 * the title (proposed from the other two) and the dates. A blueprint, when picked, fills in the rest; the optional details
 * are in a section that starts closed. POST /api/plans. The form is mounted only while the dialog is open, so it always
 * starts empty.
 */
export function CreatePlanModal(props: CreatePlanModalProps) {
  if (!props.isOpen) return null;
  return <CreatePlanDialog {...props} />;
}

function CreatePlanDialog({ onClose, employees, onPlanCreated }: CreatePlanModalProps) {
  const { t, role, locale } = useApp();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  const [blueprints, setBlueprints] = useState<Blueprint[]>([]);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [blueprintId, setBlueprintId] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [title, setTitle] = useState<string | null>(null); // null = still the proposed title
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetCompletionDate, setTargetCompletionDate] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [period, setPeriod] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [careerVision, setCareerVision] = useState("");
  const [strengths, setStrengths] = useState("");
  const [areasForGrowth, setAreasForGrowth] = useState("");
  const [budgetAllocated, setBudgetAllocated] = useState("");
  const [mentorName, setMentorName] = useState("");
  const [mentorTitle, setMentorTitle] = useState("");
  const [includeGoals, setIncludeGoals] = useState(true);
  // Fields the person typed in: a blueprint never overwrites them
  const [edited, setEdited] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    let current = true;
    fetch("/api/admin/blueprints")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        // only the blueprints in use can start a new plan
        if (current && Array.isArray(data)) setBlueprints(data.filter((b: Blueprint) => b.inUse !== false));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  const blueprint = blueprints.find((b) => String(b.id) === blueprintId) ?? null;
  const goalCount = blueprint?.goals?.length ?? 0;

  const proposedTitle = blueprint
    ? [blueprint.name, employee?.name].filter(Boolean).join(" – ")
    : [targetRole.trim(), employee?.name].filter(Boolean).join(" – ");
  const shownTitle = title ?? proposedTitle;

  const proposedPeriod = useMemo(() => {
    if (!startDate || !targetCompletionDate) return "";
    const fmt = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" });
    return `${fmt.format(new Date(startDate))} – ${fmt.format(new Date(targetCompletionDate))}`;
  }, [startDate, targetCompletionDate, locale]);

  const markEdited = (field: string) => setEdited((e) => ({ ...e, [field]: true }));

  const applyBlueprint = (id: string) => {
    setBlueprintId(id);
    const b = blueprints.find((x) => String(x.id) === id);
    if (!b) return;
    if (!edited.targetRole) setTargetRole(b.targetRole || "");
    if (!edited.careerVision) setCareerVision(b.careerVision || "");
    if (!edited.strengths) setStrengths(b.strengths || "");
    if (!edited.areasForGrowth) setAreasForGrowth(b.areasForGrowth || "");
    if (!edited.budgetAllocated) setBudgetAllocated(b.budgetAllocated ? String(b.budgetAllocated) : "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrivilegedRole(role)) {
      setError(t.adminRestrictedNotice);
      return;
    }
    if (!employee) {
      setError(t.npErrPerson);
      return;
    }
    if (!shownTitle.trim() || !targetRole.trim()) {
      setError(t.npErrFields);
      return;
    }
    if (!startDate || !targetCompletionDate || targetCompletionDate < startDate) {
      setError(t.planEndRequiredError);
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      const goals = includeGoals && blueprint?.goals ? blueprint.goals.map((g) => ({ ...g, status: "not_started" })) : [];
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: employee.id,
          title: shownTitle.trim(),
          targetRole: targetRole.trim(),
          period: period.trim() || proposedPeriod,
          startDate,
          targetCompletionDate,
          priority,
          careerVision,
          strengths,
          areasForGrowth,
          budgetAllocated: Number(budgetAllocated) || 0,
          mentorName,
          mentorTitle,
          goals,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t.npErrFailed);
      }
      onPlanCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.npErrFailed);
    } finally {
      setIsSubmitting(false);
    }
  };

  const rangeButton = "px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-plan-title"
        data-testid="create-plan-dialog"
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-auto max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in-50 duration-200"
      >
        <div className="px-6 py-5 bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-indigo-500/30">
                <Sparkles className="w-4 h-4 text-amber-300" aria-hidden="true" />
              </span>
              <h2 id="create-plan-title" className="text-xl font-bold tracking-tight">
                {t.npTitle}
              </h2>
            </div>
            <p className="text-sm text-indigo-200 mt-1">{t.npSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.npClose}
            className="p-2 rounded-xl text-indigo-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div role="alert" data-testid="create-plan-error" className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-sm rounded-xl font-medium">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="plan-employee" className={LABEL}>
              {t.npEmployee} *
            </label>
            <EmployeePicker id="plan-employee" employees={employees} value={employee} onChange={setEmployee} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="plan-template" className={LABEL}>
                {t.npTemplate}
              </label>
              <select id="plan-template" data-testid="plan-template" value={blueprintId} onChange={(e) => applyBlueprint(e.target.value)} className={INPUT}>
                <option value="">{t.npTemplateNone}</option>
                {blueprints.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                    {b.departmentName ? ` — ${b.departmentName}` : ""} ({t.npTemplateActions.replace("{n}", String(b.goals?.length ?? 0))})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="plan-target-role" className={LABEL}>
                {t.npTargetRole} *
              </label>
              <input
                id="plan-target-role"
                data-testid="plan-target-role"
                type="text"
                required
                value={targetRole}
                onChange={(e) => {
                  setTargetRole(e.target.value);
                  markEdited("targetRole");
                }}
                className={INPUT}
              />
            </div>
          </div>

          {blueprint && goalCount > 0 && (
            <label className="p-3 bg-indigo-50/60 dark:bg-indigo-500/10 rounded-xl border border-indigo-200/80 dark:border-indigo-400/30 flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <span className="flex-1">{t.npIncludeGoals.replace("{n}", String(goalCount))}</span>
              <input
                type="checkbox"
                data-testid="plan-include-goals"
                checked={includeGoals}
                onChange={(e) => setIncludeGoals(e.target.checked)}
                className="w-4 h-4 rounded cursor-pointer"
              />
            </label>
          )}

          <div>
            <label htmlFor="plan-title" className={LABEL}>
              {t.npPlanTitle} *
            </label>
            <input
              id="plan-title"
              data-testid="plan-title"
              type="text"
              required
              value={shownTitle}
              onChange={(e) => setTitle(e.target.value)}
              className={`${INPUT} font-medium`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="plan-start-date" className={LABEL}>
                {t.planStartDate} *
              </label>
              <input
                id="plan-start-date"
                data-testid="plan-start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="plan-end-date" className={LABEL}>
                {t.planEndDate} *
              </label>
              <input
                id="plan-end-date"
                data-testid="plan-end-date"
                type="date"
                required
                min={startDate || undefined}
                value={targetCompletionDate}
                onChange={(e) => setTargetCompletionDate(e.target.value)}
                className={INPUT}
              />
              <div className="flex flex-wrap gap-2 mt-2">
                <button type="button" data-testid="plan-range-6" disabled={!startDate} onClick={() => setTargetCompletionDate(addMonths(startDate, 6))} className={rangeButton}>
                  {t.npRangeSix}
                </button>
                <button type="button" data-testid="plan-range-12" disabled={!startDate} onClick={() => setTargetCompletionDate(addMonths(startDate, 12))} className={rangeButton}>
                  {t.npRangeTwelve}
                </button>
                <button
                  type="button"
                  data-testid="plan-range-year-end"
                  disabled={!startDate}
                  onClick={() => setTargetCompletionDate(`${startDate.slice(0, 4)}-12-31`)}
                  className={rangeButton}
                >
                  {t.npRangeYearEnd}
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              data-testid="plan-more-details"
              aria-expanded={detailsOpen}
              aria-controls="plan-details"
              onClick={() => setDetailsOpen((o) => !o)}
              className="flex items-center gap-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              <ChevronDown className={`w-4 h-4 transition-transform ${detailsOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              {t.npMoreDetails}
            </button>
            {/* kept in the page while closed, so what was typed or filled by a blueprint is not lost */}
            <div id="plan-details" hidden={!detailsOpen} className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <div>
                <label htmlFor="plan-period" className={LABEL}>
                  {t.npPeriod}
                </label>
                <input id="plan-period" type="text" placeholder={proposedPeriod} value={period} onChange={(e) => setPeriod(e.target.value)} className={INPUT} />
              </div>
              <div>
                <label htmlFor="plan-priority" className={LABEL}>
                  {t.npPriority}
                </label>
                <select id="plan-priority" value={priority} onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high")} className={INPUT}>
                  <option value="high">{t.npPriorityHigh}</option>
                  <option value="medium">{t.npPriorityMedium}</option>
                  <option value="low">{t.npPriorityLow}</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="plan-vision" className={LABEL}>
                  {t.npVision}
                </label>
                <textarea
                  id="plan-vision"
                  rows={2}
                  value={careerVision}
                  onChange={(e) => {
                    setCareerVision(e.target.value);
                    markEdited("careerVision");
                  }}
                  className={INPUT}
                />
              </div>
              <div>
                <label htmlFor="plan-strengths" className={LABEL}>
                  {t.npStrengths}
                </label>
                <textarea
                  id="plan-strengths"
                  rows={2}
                  value={strengths}
                  onChange={(e) => {
                    setStrengths(e.target.value);
                    markEdited("strengths");
                  }}
                  className={INPUT}
                />
              </div>
              <div>
                <label htmlFor="plan-areas" className={LABEL}>
                  {t.npAreas}
                </label>
                <textarea
                  id="plan-areas"
                  rows={2}
                  value={areasForGrowth}
                  onChange={(e) => {
                    setAreasForGrowth(e.target.value);
                    markEdited("areasForGrowth");
                  }}
                  className={INPUT}
                />
              </div>
              <div>
                <label htmlFor="plan-budget" className={LABEL}>
                  {t.npBudget}
                </label>
                <input
                  id="plan-budget"
                  type="number"
                  min="0"
                  value={budgetAllocated}
                  onChange={(e) => {
                    setBudgetAllocated(e.target.value);
                    markEdited("budgetAllocated");
                  }}
                  className={INPUT}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="plan-mentor" className={LABEL}>
                    {t.npMentorName}
                  </label>
                  <input id="plan-mentor" type="text" value={mentorName} onChange={(e) => setMentorName(e.target.value)} className={INPUT} />
                </div>
                <div>
                  <label htmlFor="plan-mentor-title" className={LABEL}>
                    {t.npMentorTitle}
                  </label>
                  <input id="plan-mentor-title" type="text" value={mentorTitle} onChange={(e) => setMentorTitle(e.target.value)} className={INPUT} />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer">
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="create-plan-submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs hover:shadow transition cursor-pointer"
            >
              {isSubmitting ? t.npCreating : t.npCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
