"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { competencyCategoryLabel } from "@/lib/value-labels";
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
import { Competency } from "@/types";
import { Trash2, Edit2, X } from "lucide-react";

import type { Ref } from "react";
import { useImperativeHandle } from "react";
import type { AdminCatalogHandle } from "@/components/admin/types";

interface AdminCompetenciesProps {
  competencies: Competency[];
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

export function AdminCompetencies({ competencies, loading, query, validityFilter, canManage, notify, onChanged, ref }: AdminCompetenciesProps) {
  const { t } = useApp();
  const q = query.toLowerCase();
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [isCompModalOpen, setIsCompModalOpen] = useState<boolean>(false);
  const [editingComp, setEditingComp] = useState<Competency | null>(null);
  const [compForm, setCompForm] = useState({
    name: "",
    category: "Technical",
    description: "",
    benchmarks: "",
  });

  // --- COMPETENCIES CRUD ---
  const handleOpenAddComp = () => {
    setEditingComp(null);
    setValidityForm(EMPTY_VALIDITY);
    setCompForm({
      name: "",
      category: "Technical",
      description: "",
      benchmarks: "1: Novice; 3: Proficient; 5: Enterprise Expert",
    });
    setIsCompModalOpen(true);
  };

  const handleOpenEditComp = (comp: Competency) => {
    setEditingComp(comp);
    setValidityForm(validityOf(comp));
    setCompForm({
      name: comp.name,
      category: comp.category,
      description: comp.description,
      benchmarks: comp.benchmarks || "",
    });
    setIsCompModalOpen(true);
  };

  const handleSaveComp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const url = editingComp ? `/api/competencies/${editingComp.id}` : "/api/competencies";
      const method = editingComp ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...compForm, ...validityPayload(validityForm) }),
      });

      if (res.ok) {
        setIsCompModalOpen(false);
        notify(editingComp ? t.admToastCompUpdated : t.admToastCompCreated);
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

  const handleDeleteComp = async (id: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    try {
      const res = await fetch(`/api/competencies/${id}`, { method: "DELETE" });
      if (res.ok) {
        notify(t.admToastCompDeleted);
        await onChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

  useImperativeHandle(ref, () => ({ openAdd: handleOpenAddComp }));

  const filteredCompetencies = competencies.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q)
  ).filter((c) => matchesValidityFilter(c, validityFilter));

  return (
    <>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4">{t.admColCompetencyName}</th>
                <th className="py-3 px-4">{t.admColDomainCategory}</th>
                <th className="py-3 px-4">{t.okrObjectiveDescription}</th>
                <th className="py-3 px-4">{t.admColBenchmarks}</th>
                <th className="py-3 px-4 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCompetencies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    {t.admEmptyCompetencies.replace("{action}", t.addNewCompetency)}
                  </td>
                </tr>
              ) : (
                filteredCompetencies.map((comp) => (
                  <tr key={comp.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{comp.name}<ValidityBadge item={comp} testId={`validity-badge-comp-${comp.id}`} /></td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded text-[11px]">
                        {competencyCategoryLabel(t, comp.category)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-xs line-clamp-2">{comp.description}</td>
                    <td className="py-3.5 px-4 text-slate-500 max-w-xs truncate">{comp.benchmarks || "1 to 5 scale"}</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditComp(comp)}
                        data-testid={`comp-edit-${comp.id}`}
                        className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 inline-flex items-center gap-1 font-semibold"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editRecord}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteComp(comp.id)}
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

      {/* --- MODAL 3: COMPETENCY FORM --- */}
      {isCompModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsCompModalOpen(false)} labelledBy="dlg-competency-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-competency-title" className="font-bold text-slate-900 text-base">
                {editingComp ? `Edit: ${editingComp.name}` : t.addNewCompetency}
              </h3>
              <button aria-label={t.excelClose} type="button" onClick={() => setIsCompModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            <form onSubmit={handleSaveComp} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admCompetencyName}</label>
                <input
                  type="text"
                  required
                  placeholder={t.admCompetencyNamePh}
                  value={compForm.name}
                  onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admColDomainCategory}</label>
                <select
                  value={compForm.category}
                  onChange={(e) => setCompForm({ ...compForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  <option value="Technical">{t.catTechnical}</option>
                  <option value="Leadership">{t.recognitionsValueLeadership}</option>
                  <option value="Communication">{t.catCommunication}</option>
                  <option value="Strategic">{t.catStrategic}</option>
                  <option value="Execution">{t.catExecution}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admDescriptionReq}</label>
                <textarea
                  rows={2}
                  required
                  placeholder={t.admScopePh}
                  value={compForm.description}
                  onChange={(e) => setCompForm({ ...compForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admBenchmarkGuide}</label>
                <textarea
                  rows={2}
                  placeholder={t.admBenchmarkPh}
                  value={compForm.benchmarks}
                  onChange={(e) => setCompForm({ ...compForm, benchmarks: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <ValidityFields value={validityForm} onChange={setValidityForm} />
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCompModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="comp-save"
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
