"use client";

import { DialogPanel } from "@/components/DialogPanel";
import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  EMPTY_VALIDITY,
  ValidityBadge,
  ValidityFields,
  matchesValidityFilter,
  validityOf,
  validityPayload,
  type ValidityFilterValue,
  type ValidityFormValue,
} from "@/components/CatalogValidity";
import { CareerBlueprint, Department } from "@/types";
import {
  Plus,
  Trash2,
  Edit2,
  X,
} from "lucide-react";

import type { Ref } from "react";
import { useImperativeHandle } from "react";
import type { AdminCatalogHandle } from "@/components/admin/types";

interface AdminBlueprintsProps {
  blueprints: CareerBlueprint[];
  departments: Department[];
  loading: boolean;
  /** Text typed in the search box of the Administration page. */
  query: string;
  validityFilter: ValidityFilterValue;
  canManage: boolean;
  notify: (message: string, type?: "success" | "error") => void;
  /** Reloads the tables and tells the rest of the app that the catalogs changed. */
  onChanged: () => Promise<void>;
  ref?: Ref<AdminCatalogHandle>;
}

export function AdminBlueprints({ blueprints, departments, loading, query, validityFilter, canManage, notify, onChanged, ref }: AdminBlueprintsProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const q = query.toLowerCase();
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [isBlueprintModalOpen, setIsBlueprintModalOpen] = useState<boolean>(false);
  const [editingBlueprint, setEditingBlueprint] = useState<CareerBlueprint | null>(null);
  type BlueprintFormGoal = {
    title: string;
    frameworkCategory: "experiential_70" | "social_20" | "formal_10" | "self_learning";
    description: string;
    priority: "low" | "medium" | "high";
    estimatedHours: number;
    cost: number;
    successCriteria: string;
    resourceType?: "" | "book" | "film" | "video" | "podcast" | null;
    resourceCreator?: string | null;
    resourceUrl?: string | null;
  };
  const [blueprintForm, setBlueprintForm] = useState<{
    name: string;
    targetRole: string;
    departmentName: string;
    period: string;
    careerVision: string;
    strengths: string;
    areasForGrowth: string;
    budgetAllocated: number;
    goals: BlueprintFormGoal[];
  }>({
    name: "",
    targetRole: "",
    departmentName: "Engineering & Tech",
    period: "Annual 2026",
    careerVision: "",
    strengths: "",
    areasForGrowth: "",
    budgetAllocated: 2500,
    goals: [
      {
        title: "",
        frameworkCategory: "experiential_70",
        description: "",
        priority: "high",
        estimatedHours: 40,
        cost: 0,
        successCriteria: "",
      },
    ],
  });

  // --- BLUEPRINTS CRUD ---
  const handleOpenAddBlueprint = () => {
    setEditingBlueprint(null);
    setValidityForm(EMPTY_VALIDITY);
    setBlueprintForm({
      name: "",
      targetRole: "",
      departmentName: departments[0]?.name || "Engineering & Tech",
      period: "Annual 2026",
      careerVision: "",
      strengths: "",
      areasForGrowth: "",
      budgetAllocated: 2500,
      goals: [
        {
          title: "Lead core domain initiative",
          frameworkCategory: "experiential_70",
          description: "Hands-on project delivery",
          priority: "high",
          estimatedHours: 40,
          cost: 0,
          successCriteria: "Production deployment with sign-off",
        },
      ],
    });
    setIsBlueprintModalOpen(true);
  };

  const handleOpenEditBlueprint = (bp: CareerBlueprint) => {
    setEditingBlueprint(bp);
    setValidityForm(validityOf(bp));
    setBlueprintForm({
      name: bp.name,
      targetRole: bp.targetRole,
      departmentName: bp.departmentName,
      period: bp.period,
      careerVision: bp.careerVision || "",
      strengths: bp.strengths || "",
      areasForGrowth: bp.areasForGrowth || "",
      budgetAllocated: bp.budgetAllocated,
      goals: bp.goals && bp.goals.length > 0 ? bp.goals : [
        {
          title: "Lead core domain initiative",
          frameworkCategory: "experiential_70",
          description: "Hands-on project delivery",
          priority: "high",
          estimatedHours: 40,
          cost: 0,
          successCriteria: "Production deployment with sign-off",
        },
      ],
    });
    setIsBlueprintModalOpen(true);
  };

  const handleSaveBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const url = editingBlueprint ? `/api/admin/blueprints/${editingBlueprint.id}` : "/api/admin/blueprints";
      const method = editingBlueprint ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...blueprintForm, ...validityPayload(validityForm) }),
      });

      if (res.ok) {
        setIsBlueprintModalOpen(false);
        notify(editingBlueprint ? t.admToastBpUpdated : t.admToastBpCreated);
        await onChanged();
      } else {
        const errData = await res.json();
        notify(errData.error || t.errOperationFailed, "error");
      }
    } catch (err: any) {
      notify(err.message || t.errSaveFailed, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteBlueprint = async (id: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    try {
      const res = await fetch(`/api/admin/blueprints/${id}`, { method: "DELETE" });
      if (res.ok) {
        notify(t.admToastBpDeleted);
        await onChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

  useImperativeHandle(ref, () => ({ openAdd: handleOpenAddBlueprint }));

  const filteredBlueprints = blueprints.filter(
    (b) =>
      b.name.toLowerCase().includes(q) ||
      b.targetRole.toLowerCase().includes(q) ||
      b.departmentName.toLowerCase().includes(q)
  ).filter((b) => matchesValidityFilter(b, validityFilter));

  return (
    <>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4">{t.admColBlueprintTitle}</th>
                <th className="py-3 px-4">{t.targetRoleLabel}</th>
                <th className="py-3 px-4">{t.deptFilter}</th>
                <th className="py-3 px-4">{t.admColPeriod}</th>
                <th className="py-3 px-4">{t.trainingBudget}</th>
                <th className="py-3 px-4">{t.admColMilestones}</th>
                <th className="py-3 px-4 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBlueprints.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {t.admEmptyBlueprints.replace("{action}", t.addNewBlueprint)}
                  </td>
                </tr>
              ) : (
                filteredBlueprints.map((bp) => (
                  <tr key={bp.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{bp.name}<ValidityBadge item={bp} testId={`validity-badge-bp-${bp.id}`} /></td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded">
                        {bp.targetRole}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 font-medium">{bp.departmentName}</td>
                    <td className="py-3.5 px-4 text-slate-500">{bp.period}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-700">{formatMoney(bp.budgetAllocated)}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {bp.goals?.length || 0} 70-20-10 goals
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditBlueprint(bp)}
                        data-testid={`bp-edit-${bp.id}`}
                        className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 inline-flex items-center gap-1 font-semibold"
                        title={t.editRecord}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editRecord}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlueprint(bp.id)}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 transition rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center gap-1 font-semibold"
                        title={t.deleteRecord}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.deleteRecord}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* --- MODAL 1: CAREER BLUEPRINT FORM --- */}
      {isBlueprintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          <DialogPanel onClose={() => setIsBlueprintModalOpen(false)} labelledBy="dlg-blueprint-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl my-auto max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in-50 duration-200">
            <div className="px-6 py-4 bg-indigo-900 text-white flex items-center justify-between shrink-0">
              <h3 id="dlg-blueprint-title" className="font-bold text-base">
                {editingBlueprint ? `Edit: ${editingBlueprint.name}` : t.addNewBlueprint}
              </h3>
              <button aria-label={t.excelClose} type="button" onClick={() => setIsBlueprintModalOpen(false)}>
                <X className="w-5 h-5 text-indigo-200 hover:text-white" />
              </button>
            </div>

            <form onSubmit={handleSaveBlueprint} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">{t.admBlueprintName}</label>
                  <input
                    type="text"
                    required
                    placeholder={t.admBlueprintNamePh}
                    value={blueprintForm.name}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.targetRoleLabel} *</label>
                  <input
                    type="text"
                    required
                    placeholder={t.admTargetRolePh}
                    value={blueprintForm.targetRole}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, targetRole: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.deptFilter}</label>
                  <select
                    value={blueprintForm.departmentName}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, departmentName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admTargetPeriod}</label>
                  <input
                    type="text"
                    value={blueprintForm.period}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, period: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{currencyLabel(t.admLearningBudget)}</label>
                  <input
                    type="number"
                    value={blueprintForm.budgetAllocated}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, budgetAllocated: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">{t.admCareerVision}</label>
                  <textarea
                    rows={2}
                    placeholder={t.admCareerVisionPh}
                    value={blueprintForm.careerVision}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, careerVision: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admStrengths}</label>
                  <textarea
                    rows={2}
                    value={blueprintForm.strengths}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, strengths: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admGrowthAreas}</label>
                  <textarea
                    rows={2}
                    value={blueprintForm.areasForGrowth}
                    onChange={(e) => setBlueprintForm({ ...blueprintForm, areasForGrowth: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {/* Goals Editor */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-800">Pre-Mapped 70-20-10 + {t.selfLearning} Goals ({blueprintForm.goals.length})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBlueprintForm({
                        ...blueprintForm,
                        goals: [
                          ...blueprintForm.goals,
                          {
                            title: "",
                            frameworkCategory: "experiential_70",
                            description: "",
                            priority: "medium",
                            estimatedHours: 20,
                            cost: 0,
                            successCriteria: "",
                            resourceType: "",
                            resourceCreator: "",
                            resourceUrl: "",
                          },
                        ],
                      })
                    }
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> {t.admAddGoalMilestone}
                  </button>
                </div>

                <div className="space-y-3">
                  {blueprintForm.goals.map((g, idx) => (
                    <div key={idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-700 text-[11px]">Milestone #{idx + 1}</span>
                        {blueprintForm.goals.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBlueprintForm({
                                ...blueprintForm,
                                goals: blueprintForm.goals.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          required
                          placeholder={t.admGoalTitlePh}
                          value={g.title}
                          onChange={(e) => {
                            const updated = [...blueprintForm.goals];
                            updated[idx].title = e.target.value;
                            setBlueprintForm({ ...blueprintForm, goals: updated });
                          }}
                          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-gray-800"
                        />

                        <select
                          data-testid={`bp-goal-category-${idx}`}
                          aria-label={t.tblCategory}
                          value={g.frameworkCategory}
                          onChange={(e) => {
                            const updated = [...blueprintForm.goals];
                            updated[idx].frameworkCategory = e.target.value as any;
                            setBlueprintForm({ ...blueprintForm, goals: updated });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 font-semibold"
                        >
                          <option value="experiential_70">70% Experiential</option>
                          <option value="social_20">20% Social Mentorship</option>
                          <option value="formal_10">10% Formal Course</option>
                          <option value="self_learning">{t.selfLearning}</option>
                        </select>
                      </div>

                      {g.frameworkCategory === "self_learning" && (
                        <div data-testid={`bp-self-learning-${idx}`} className="space-y-1.5 p-2 rounded-lg border border-sky-200 dark:border-sky-400/30 bg-sky-50/50 dark:bg-sky-500/5">
                          <p className="text-[11px] text-slate-500">{t.selfLearningHint}. {t.blueprintSelfLearningHint}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              data-testid={`bp-resource-type-${idx}`}
                              aria-label={t.resourceTypeLabel}
                              value={g.resourceType || ""}
                              onChange={(e) => {
                                const updated = [...blueprintForm.goals];
                                updated[idx].resourceType = e.target.value as "" | "book" | "film" | "video" | "podcast";
                                setBlueprintForm({ ...blueprintForm, goals: updated });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-gray-800"
                            >
                              <option value="">{t.resourceTypeLabel}: {t.resourceNone}</option>
                              <option value="book">{t.resourceBook}</option>
                              <option value="film">{t.resourceFilm}</option>
                              <option value="video">{t.resourceVideo}</option>
                              <option value="podcast">{t.resourcePodcast}</option>
                            </select>
                            <input
                              type="text"
                              data-testid={`bp-resource-creator-${idx}`}
                              aria-label={t.resourceCreatorLabel}
                              placeholder={t.resourceCreatorLabel}
                              maxLength={300}
                              value={g.resourceCreator || ""}
                              onChange={(e) => {
                                const updated = [...blueprintForm.goals];
                                updated[idx].resourceCreator = e.target.value;
                                setBlueprintForm({ ...blueprintForm, goals: updated });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-gray-800"
                            />
                            <input
                              type="url"
                              data-testid={`bp-resource-url-${idx}`}
                              aria-label={t.resourceUrlLabel}
                              placeholder={t.resourceUrlLabel}
                              maxLength={2000}
                              value={g.resourceUrl || ""}
                              onChange={(e) => {
                                const updated = [...blueprintForm.goals];
                                updated[idx].resourceUrl = e.target.value;
                                setBlueprintForm({ ...blueprintForm, goals: updated });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-gray-800"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <ValidityFields value={validityForm} onChange={setValidityForm} />
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsBlueprintModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="bp-save"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : t.saveChangesBtn}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      )}
    </>
  );
}
