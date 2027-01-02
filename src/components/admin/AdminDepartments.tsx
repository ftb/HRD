"use client";

import { DialogPanel } from "@/components/DialogPanel";
import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { EMPTY_VALIDITY, type ValidityFilterValue, type ValidityFormValue } from "@/components/CatalogValidity";
import { Department } from "@/types";
import {
  Trash2,
  Edit2,
  X,
  Briefcase,
} from "lucide-react";

import type { Ref } from "react";
import { useImperativeHandle } from "react";
import type { AdminCatalogHandle } from "@/components/admin/types";

interface AdminDepartmentsProps {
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

export function AdminDepartments({ departments, loading, query, validityFilter, canManage, notify, onChanged, ref }: AdminDepartmentsProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const q = query.toLowerCase();
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [isDeptModalOpen, setIsDeptModalOpen] = useState<boolean>(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState({
    name: "",
    code: "",
    budget: 25000,
    description: "",
    icon: "Briefcase",
  });

  // --- DEPARTMENTS CRUD ---
  const handleOpenAddDept = () => {
    setEditingDept(null);
    setDeptForm({
      name: "",
      code: "",
      budget: 25000,
      description: "",
      icon: "Briefcase",
    });
    setIsDeptModalOpen(true);
  };

  const handleOpenEditDept = (dept: Department) => {
    setEditingDept(dept);
    setDeptForm({
      name: dept.name,
      code: dept.code,
      budget: dept.budget,
      description: dept.description || "",
      icon: dept.icon || "Briefcase",
    });
    setIsDeptModalOpen(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const url = editingDept ? `/api/departments/${editingDept.id}` : "/api/departments";
      const method = editingDept ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(deptForm),
      });

      if (res.ok) {
        setIsDeptModalOpen(false);
        notify(editingDept ? t.admToastDeptUpdated : t.admToastDeptCreated);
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

  const handleDeleteDept = async (id: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    try {
      const res = await fetch(`/api/departments/${id}`, { method: "DELETE" });
      if (res.ok) {
        notify(t.admToastDeptDeleted);
        await onChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

  useImperativeHandle(ref, () => ({ openAdd: handleOpenAddDept }));

  const filteredDepartments = departments.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q) ||
      (d.description && d.description.toLowerCase().includes(q))
  );

  return (
    <>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4">{t.admColDepartmentName}</th>
                <th className="py-3 px-4">{t.admColCode}</th>
                <th className="py-3 px-4">{t.admColTrainingBudget}</th>
                <th className="py-3 px-4">{t.admColTeamSize}</th>
                <th className="py-3 px-4">{t.okrObjectiveDescription}</th>
                <th className="py-3 px-4 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDepartments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {t.admEmptyDepartments.replace("{action}", t.addNewDepartment)}
                  </td>
                </tr>
              ) : (
                filteredDepartments.map((dept) => (
                  <tr key={dept.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{dept.name}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                        {dept.code}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">{formatMoney(dept.budget ?? 0)}</td>
                    <td className="py-3.5 px-4 text-slate-600">{dept.headcount || 0} members</td>
                    <td className="py-3.5 px-4 text-slate-500 max-w-xs truncate">{dept.description || "—"}</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditDept(dept)}
                        className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 inline-flex items-center gap-1 font-semibold"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editRecord}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDept(dept.id)}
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

      {/* --- MODAL 4: DEPARTMENT FORM --- */}
      {isDeptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsDeptModalOpen(false)} labelledBy="dlg-department-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-department-title" className="font-bold text-slate-900 text-base">
                {editingDept ? `Edit: ${editingDept.name}` : t.addNewDepartment}
              </h3>
              <button aria-label={t.excelClose} type="button" onClick={() => setIsDeptModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            <form onSubmit={handleSaveDept} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admDepartmentNameReq}</label>
                <input
                  type="text"
                  required
                  placeholder={t.admDepartmentNamePh}
                  value={deptForm.name}
                  onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admCodeReq}</label>
                  <input
                    type="text"
                    required
                    placeholder={t.admCodePh}
                    value={deptForm.code}
                    onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 uppercase font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{currencyLabel(t.admAnnualBudget)}</label>
                  <input
                    type="number"
                    value={deptForm.budget}
                    onChange={(e) => setDeptForm({ ...deptForm, budget: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.okrObjectiveDescription}</label>
                <textarea
                  rows={2}
                  placeholder={t.admDepartmentFocusPh}
                  value={deptForm.description}
                  onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsDeptModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="dept-save"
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
