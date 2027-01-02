"use client";
import React from "react";
import { DevelopmentPlan } from "@/types";
import { CheckCircle2, Award, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";

export interface VisionFormState {
  careerVision: string;
  strengths: string;
  areasForGrowth: string;
  targetRole: string;
  period: string;
  startDate: string;
  targetCompletionDate: string;
  budgetAllocated: number;
}

interface VisionTabProps {
  plan: DevelopmentPlan;
  canManagePlan: boolean;
  visionForm: VisionFormState;
  setVisionForm: React.Dispatch<React.SetStateAction<VisionFormState>>;
  isEditingVision: boolean;
  setIsEditingVision: (editing: boolean) => void;
  isSubmitting: boolean;
  handleSaveVision: (e: React.FormEvent) => Promise<void>;
}

/** Career vision, strengths, growth areas, mentor and budget of a plan, with the form to edit them. */
export function VisionTab({ plan, canManagePlan, visionForm, setVisionForm, isEditingVision, setIsEditingVision, isSubmitting, handleSaveVision }: VisionTabProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const budgetSpent = plan.budgetSpent ?? plan.calculatedBudgetSpent ?? 0;
  const budgetAllocated = plan.budgetAllocated || 2000;

  return (
    <>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">{t.pdVisionTitle}</h4>
              <p className="text-xs text-slate-500">
                {t.pdVisionIntro}
              </p>
            </div>

            {canManagePlan && (!isEditingVision ? (
              <button
                type="button"
                onClick={() => setIsEditingVision(true)}
                data-testid="edit-vision"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-400/30 transition cursor-pointer"
              >
                {t.editVision}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingVision(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                Cancel
              </button>
            ))}
          </div>

          {!isEditingVision ? (
            <div className="space-y-4">
              {/* Career Vision Card */}
              <div className="p-5 bg-gradient-to-r from-indigo-50/50 dark:from-indigo-500/10 to-purple-50/40 dark:to-purple-500/10 rounded-xl border border-indigo-100 dark:border-indigo-400/30 space-y-2">
                <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-300 font-bold text-xs uppercase tracking-wider">
                  <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>{t.pdCareerVisionTarget}</span>
                </div>
                <p className="text-sm font-medium text-slate-800 leading-relaxed">
                  {plan.careerVision || t.pdNoVision}
                </p>
              </div>

              {/* Strengths & Growth Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 bg-emerald-50/40 dark:bg-emerald-500/10 rounded-xl border border-emerald-200/80 dark:border-emerald-400/30 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.admStrengths}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {plan.strengths || t.pdNoStrengths}
                  </p>
                </div>

                <div className="p-5 bg-amber-50/40 dark:bg-amber-500/10 rounded-xl border border-amber-200/80 dark:border-amber-400/30 space-y-2">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs uppercase tracking-wider">
                    <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>{t.pdGrowthAreas}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {plan.areasForGrowth || t.pdNoGrowth}
                  </p>
                </div>
              </div>

              {/* Mentorship & Budget summary */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 font-medium">{t.pdAssignedMentorLabel}</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {plan.mentorName || t.pdNoMentor} {plan.mentorTitle && `(${plan.mentorTitle})`}
                  </div>
                </div>

                <div>
                  <span className="text-slate-500 font-medium">{t.pdAllocatedBudgetLabel}</span>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {formatMoney(plan.budgetAllocated)} ({t.pdSpent} {formatMoney(budgetSpent)})
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveVision} className="p-5 bg-slate-50 rounded-xl border border-indigo-200 dark:border-indigo-400/30 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.targetRoleLabel}</label>
                  <input
                    type="text"
                    value={visionForm.targetRole}
                    onChange={(e) => setVisionForm({ ...visionForm, targetRole: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.admColPeriod}</label>
                  <input
                    type="text"
                    value={visionForm.period}
                    onChange={(e) => setVisionForm({ ...visionForm, period: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="vision-start-date" className="block font-medium text-slate-700 mb-1">{t.planStartDate}</label>
                  <input
                    id="vision-start-date"
                    data-testid="plan-start-date"
                    type="date"
                    value={visionForm.startDate}
                    onChange={(e) => setVisionForm({ ...visionForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="vision-end-date" className="block font-medium text-slate-700 mb-1">{t.planEndDate} *</label>
                  <input
                    id="vision-end-date"
                    data-testid="plan-end-date"
                    type="date"
                    required
                    min={visionForm.startDate || undefined}
                    value={visionForm.targetCompletionDate}
                    onChange={(e) => setVisionForm({ ...visionForm, targetCompletionDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">{t.admCareerVision}</label>
                  <textarea
                    rows={3}
                    value={visionForm.careerVision}
                    onChange={(e) => setVisionForm({ ...visionForm, careerVision: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdStrengthsShort}</label>
                  <textarea
                    rows={3}
                    value={visionForm.strengths}
                    onChange={(e) => setVisionForm({ ...visionForm, strengths: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdAreasGrowthShort}</label>
                  <textarea
                    rows={3}
                    value={visionForm.areasForGrowth}
                    onChange={(e) => setVisionForm({ ...visionForm, areasForGrowth: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{currencyLabel(t.pdLearningBudget)}</label>
                  <input
                    type="number"
                    value={visionForm.budgetAllocated}
                    onChange={(e) => setVisionForm({ ...visionForm, budgetAllocated: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditingVision(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="save-vision"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {isSubmitting ? "Saving..." : t.saveChanges}
                </button>
              </div>
            </form>
          )}
        </div>
    </>
  );
}
