"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { seniorityLabel } from "@/lib/value-labels";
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
import { TargetRole, Department } from "@/types";
import { Trash2, Edit2, X } from "lucide-react";

import type { Ref } from "react";
import { useImperativeHandle } from "react";
import type { AdminCatalogHandle } from "@/components/admin/types";

interface AdminTargetsProps {
  targets: TargetRole[];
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

export function AdminTargets({ targets, departments, loading, query, validityFilter, canManage, notify, onChanged, ref }: AdminTargetsProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const q = query.toLowerCase();
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [isTargetModalOpen, setIsTargetModalOpen] = useState<boolean>(false);
  const [editingTarget, setEditingTarget] = useState<TargetRole | null>(null);
  const [targetForm, setTargetForm] = useState({
    title: "",
    department: "Engineering & Tech",
    level: "Senior",
    coreCompetencies: "",
    benchmarkTargetScore: 4,
    targetAnnualBudget: 2500,
    experienceYears: "4-7 years",
    description: "",
  });

  // --- TARGET ROLES CRUD ---
  const handleOpenAddTarget = () => {
    setEditingTarget(null);
    setValidityForm(EMPTY_VALIDITY);
    setTargetForm({
      title: "",
      department: departments[0]?.name || "Engineering & Tech",
      level: "Senior",
      coreCompetencies: "",
      benchmarkTargetScore: 4,
      targetAnnualBudget: 2500,
      experienceYears: "4-7 years",
      description: "",
    });
    setIsTargetModalOpen(true);
  };

  const handleOpenEditTarget = (target: TargetRole) => {
    setEditingTarget(target);
    setValidityForm(validityOf(target));
    setTargetForm({
      title: target.title,
      department: target.department,
      level: target.level,
      coreCompetencies: target.coreCompetencies || "",
      benchmarkTargetScore: target.benchmarkTargetScore,
      targetAnnualBudget: target.targetAnnualBudget,
      experienceYears: target.experienceYears || "4-7 years",
      description: target.description || "",
    });
    setIsTargetModalOpen(true);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const url = editingTarget ? `/api/admin/targets/${editingTarget.id}` : "/api/admin/targets";
      const method = editingTarget ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...targetForm, ...validityPayload(validityForm) }),
      });

      if (res.ok) {
        setIsTargetModalOpen(false);
        notify(editingTarget ? t.admToastTargetUpdated : t.admToastTargetCreated);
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

  const handleDeleteTarget = async (id: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    try {
      const res = await fetch(`/api/admin/targets/${id}`, { method: "DELETE" });
      if (res.ok) {
        notify(t.admToastTargetDeleted);
        await onChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

  useImperativeHandle(ref, () => ({ openAdd: handleOpenAddTarget }));

  const filteredTargets = targets.filter(
    (tr) =>
      tr.title.toLowerCase().includes(q) ||
      tr.department.toLowerCase().includes(q) ||
      tr.level.toLowerCase().includes(q) ||
      (tr.coreCompetencies && tr.coreCompetencies.toLowerCase().includes(q))
  ).filter((tr) => matchesValidityFilter(tr, validityFilter));

  return (
    <>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4">{t.targetRoleLabel}</th>
                <th className="py-3 px-4">{t.deptFilter}</th>
                <th className="py-3 px-4">{t.admColSeniority}</th>
                <th className="py-3 px-4">{t.benchmarkScoreLabel}</th>
                <th className="py-3 px-4">{t.experienceLabel}</th>
                <th className="py-3 px-4">{currencyLabel(t.targetBudgetLabel)}</th>
                <th className="py-3 px-4 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTargets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {t.admEmptyTargets.replace("{action}", t.addNewTarget)}
                  </td>
                </tr>
              ) : (
                filteredTargets.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">{tr.title}<ValidityBadge item={tr} testId={`validity-badge-target-${tr.id}`} /></span>
                      {tr.coreCompetencies && (
                        <span className="text-[11px] text-slate-500 truncate block max-w-xs">
                          Core: {tr.coreCompetencies}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-700">{tr.department}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">
                        {seniorityLabel(t, tr.level)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-0.5 rounded-full font-bold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30">
                        {tr.benchmarkTargetScore} / 5
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{tr.experienceYears || "3-5 years"}</td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">{formatMoney(tr.targetAnnualBudget)}</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditTarget(tr)}
                        data-testid={`target-edit-${tr.id}`}
                        className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 inline-flex items-center gap-1 font-semibold"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editRecord}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTarget(tr.id)}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 transition rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center gap-1 font-semibold"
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

      {/* --- MODAL 2: TARGET ROLE FORM --- */}
      {isTargetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsTargetModalOpen(false)} labelledBy="dlg-target-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-target-title" className="font-bold text-slate-900 text-base">
                {editingTarget ? `Edit: ${editingTarget.title}` : t.addNewTarget}
              </h3>
              <button aria-label={t.excelClose} type="button" onClick={() => setIsTargetModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            <form onSubmit={handleSaveTarget} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.targetRoleLabel} Title *</label>
                <input
                  type="text"
                  required
                  placeholder={t.admTargetTitlePh}
                  value={targetForm.title}
                  onChange={(e) => setTargetForm({ ...targetForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.deptFilter}</label>
                  <select
                    value={targetForm.department}
                    onChange={(e) => setTargetForm({ ...targetForm, department: e.target.value })}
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
                  <label className="block font-semibold text-slate-700 mb-1">{t.admColSeniority}</label>
                  <select
                    value={targetForm.level}
                    onChange={(e) => setTargetForm({ ...targetForm, level: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Junior">{t.lvlJunior}</option>
                    <option value="Mid-Level">{t.lvlMid}</option>
                    <option value="Senior">{t.lvlSenior}</option>
                    <option value="Lead">{t.lvlLead}</option>
                    <option value="Manager">{t.managerRole}</option>
                    <option value="Director">{t.lvlDirector}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.benchmarkScoreLabel}</label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={targetForm.benchmarkTargetScore}
                    onChange={(e) => setTargetForm({ ...targetForm, benchmarkTargetScore: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{currencyLabel(t.targetBudgetLabel)}</label>
                  <input
                    type="number"
                    value={targetForm.targetAnnualBudget}
                    onChange={(e) => setTargetForm({ ...targetForm, targetAnnualBudget: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.experienceLabel}</label>
                <input
                  type="text"
                  placeholder={t.admExperiencePh}
                  value={targetForm.experienceYears}
                  onChange={(e) => setTargetForm({ ...targetForm, experienceYears: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admCoreCompetencies}</label>
                <input
                  type="text"
                  placeholder={t.admCoreCompetenciesPh}
                  value={targetForm.coreCompetencies}
                  onChange={(e) => setTargetForm({ ...targetForm, coreCompetencies: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admRoleDescription}</label>
                <textarea
                  rows={2}
                  value={targetForm.description}
                  onChange={(e) => setTargetForm({ ...targetForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <ValidityFields value={validityForm} onChange={setValidityForm} />
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTargetModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="target-save"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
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
