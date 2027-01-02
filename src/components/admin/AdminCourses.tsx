"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { courseCategoryLabel } from "@/lib/value-labels";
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
import { TrainingCourse } from "@/types";
import { Trash2, Edit2, X } from "lucide-react";


interface AdminCoursesProps {
  courses: TrainingCourse[];
  loading: boolean;
  /** Text typed in the search box of the Administration page. */
  query: string;
  validityFilter: ValidityFilterValue;
  canManage: boolean;
  notify: (message: string, type?: "success" | "error") => void;
  /** Reloads the tables and tells the rest of the app that the catalogs changed. */
  onChanged: () => Promise<void>;
}

export function AdminCourses({ courses, loading, query, validityFilter, canManage, notify, onChanged }: AdminCoursesProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const q = query.toLowerCase();
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [isCourseModalOpen, setIsCourseModalOpen] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<TrainingCourse | null>(null);
  const [courseForm, setCourseForm] = useState({
    title: "",
    provider: "",
    category: "Leadership",
    frameworkCategory: "formal_10",
    durationHours: 16,
    cost: 500,
    level: "Intermediate",
    description: "",
    skillsCovered: "",
    certificationOffered: true,
    url: "",
  });

  // --- TRAINING COURSES CRUD ---
  const handleOpenEditCourse = (course: TrainingCourse) => {
    setEditingCourse(course);
    setValidityForm(validityOf(course));
    setCourseForm({
      title: course.title,
      provider: course.provider,
      category: course.category,
      frameworkCategory: course.frameworkCategory,
      durationHours: course.durationHours,
      cost: course.cost,
      level: course.level,
      description: course.description,
      skillsCovered: course.skillsCovered || "",
      certificationOffered: course.certificationOffered,
      url: course.url || "",
    });
    setIsCourseModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const url = editingCourse ? `/api/courses/${editingCourse.id}` : "/api/courses";
      const method = editingCourse ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...courseForm, ...validityPayload(validityForm) }),
      });

      if (res.ok) {
        setIsCourseModalOpen(false);
        notify(editingCourse ? t.admToastCourseUpdated : t.admToastCourseCreated);
        await onChanged();
      }
    } catch (err: any) {
      notify(err.message || t.errSaveCourseFailed, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCourse = async (id: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    try {
      const res = await fetch(`/api/courses/${id}`, { method: "DELETE" });
      if (res.ok) {
        notify(t.admToastCourseDeleted);
        await onChanged();
      }
    } catch (err) {
      notify(t.errDeleteCourseFailed, "error");
    }
  };


  const filteredCourses = courses.filter(
    (crs) =>
      crs.title.toLowerCase().includes(q) ||
      crs.provider.toLowerCase().includes(q) ||
      crs.category.toLowerCase().includes(q)
  ).filter((crs) => matchesValidityFilter(crs, validityFilter));

  return (
    <>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4">{t.admColCourseTitle}</th>
                <th className="py-3 px-4">{t.aiAdminProvider}</th>
                <th className="py-3 px-4">{t.tblCategory}</th>
                <th className="py-3 px-4">{t.admColHours}</th>
                <th className="py-3 px-4">{t.cost}</th>
                <th className="py-3 px-4">{t.tblLevel}</th>
                <th className="py-3 px-4 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCourses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {t.settingsNoCourses}
                  </td>
                </tr>
              ) : (
                filteredCourses.map((crs) => (
                  <tr key={crs.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{crs.title}<ValidityBadge item={crs} testId={`validity-badge-course-${crs.id}`} /></td>
                    <td className="py-3.5 px-4 text-indigo-700 dark:text-indigo-300 font-medium">{crs.provider}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                        {courseCategoryLabel(t, crs.category)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{crs.durationHours} hrs</td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">{formatMoney(crs.cost)}</td>
                    <td className="py-3.5 px-4 text-slate-500">{crs.level}</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditCourse(crs)}
                        data-testid={`course-edit-${crs.id}`}
                        className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 inline-flex items-center gap-1 font-semibold"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.editRecord}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCourse(crs.id)}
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

      {/* --- MODAL 5: COURSE FORM --- */}
      {isCourseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsCourseModalOpen(false)} labelledBy="dlg-course-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-course-title" className="font-bold text-slate-900 text-base">
                {editingCourse ? `Edit: ${editingCourse.title}` : t.addTrainingCourse}
              </h3>
              <button aria-label={t.excelClose} type="button" onClick={() => setIsCourseModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            <form onSubmit={handleSaveCourse} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admCourseTitleReq}</label>
                <input
                  type="text"
                  required
                  value={courseForm.title}
                  onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admProviderReq}</label>
                  <input
                    type="text"
                    required
                    value={courseForm.provider}
                    onChange={(e) => setCourseForm({ ...courseForm, provider: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.tblCategory}</label>
                  <select
                    value={courseForm.category}
                    onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Leadership">{t.recognitionsValueLeadership}</option>
                    <option value="Tech & Engineering">{t.courseCatTech}</option>
                    <option value="Product & Strategy">{t.courseCatProduct}</option>
                    <option value="Communication">{t.catCommunication}</option>
                    <option value="Data & AI">{t.courseCatData}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.admDurationHours}</label>
                  <input
                    type="number"
                    value={courseForm.durationHours}
                    onChange={(e) => setCourseForm({ ...courseForm, durationHours: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{currencyLabel(t.admCostUsd)}</label>
                  <input
                    type="number"
                    value={courseForm.cost}
                    onChange={(e) => setCourseForm({ ...courseForm, cost: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.admSkillsCovered}</label>
                <input
                  type="text"
                  value={courseForm.skillsCovered}
                  onChange={(e) => setCourseForm({ ...courseForm, skillsCovered: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.okrObjectiveDescription}</label>
                <textarea
                  rows={2}
                  value={courseForm.description}
                  onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <ValidityFields value={validityForm} onChange={setValidityForm} />
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCourseModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="course-save"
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
