"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { courseCategoryLabel } from "@/lib/value-labels";
import React, { useState, useEffect } from "react";
import { discardBody } from "@/lib/http";
import { isPrivilegedRole } from "@/lib/roles";
import ExcelCatalogActions from "@/components/ExcelCatalogActions";
import ViewModeToggle, { useViewMode } from "@/components/ViewModeToggle";
import { TrainingCourse, DevelopmentPlan } from "@/types";
import {
  BookOpen,
  Award,
  Coins,
  Clock,
  ExternalLink,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Sparkles,
  Building,
} from "lucide-react";

/** Plans offered at a time in the "add to a plan" dialog. */
const ASSIGN_PLANS_LIMIT = 20;

/** `onCourseAddedToPlan` runs after a course became a goal. The plan a course goes to is searched on the server. */
interface CourseCatalogViewProps {
  onCourseAddedToPlan: () => void;
}

import { ValidityBadge, isNotInUse } from "@/components/CatalogValidity";
import { useApp } from "@/context/AppContext";

/**
 * The training course catalog: search and filters, grid or table, validity badges and the "add to a plan" action (it warns for a course not in use). HR can also use Excel export and import.
 */
export function CourseCatalogView({ onCourseAddedToPlan }: CourseCatalogViewProps) {
  const { t, role, formatMoney, currencyLabel } = useApp();
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useViewMode("courses");

  // Add to plan modal
  const [isAssigning, setIsAssigning] = useState<boolean>(false);
  const [selectedCourse, setSelectedCourse] = useState<TrainingCourse | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  // The plans offered in the "add to a plan" dialog: the first matches of the search, asked of the server
  const [plans, setPlans] = useState<DevelopmentPlan[]>([]);
  const [planSearch, setPlanSearch] = useState<string>("");
  const [pickedPlan, setPickedPlan] = useState<DevelopmentPlan | null>(null); // stays listed when a new search no longer finds it
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // New course modal
  const [isCreatingCourse, setIsCreatingCourse] = useState<boolean>(false);
  const [newCourse, setNewCourse] = useState({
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

  const fetchCourses = async () => {
    setLoading(true);
    await fetchCoursesCore();
  };

  const fetchCoursesCore = async () => {
    try {
      const res = await fetch("/api/courses");
      if (res.ok) {
        const data = await res.json();
        setCourses(data);
      }
    } catch (err) {
      console.error("Failed to load courses:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoursesCore();
  }, []);

  // Courses are added to the plan itself: only drafts and plans under review can take them. Every plan is listed,
  // with its status, and choosing one that cannot take the course says why (instead of leaving it out of the list).
  const listedPlans = pickedPlan && !plans.some((p) => p.id === pickedPlan.id) ? [pickedPlan, ...plans] : plans;
  const editablePlans = listedPlans.filter((p) => p.permissions?.canEditPlan);
  const statusLabels: Record<string, string> = {
    draft: t.statusDraft,
    in_progress: t.statusInProgress,
    under_review: t.statusUnderReview,
    completed: t.statusCompleted,
    needs_attention: t.statusNeedsAttention,
  };
  const selectedPlan = listedPlans.find((p) => String(p.id) === selectedPlanId);
  const selectedBlocked = !!selectedPlan && !selectedPlan.permissions?.canEditPlan;
  const [assignError, setAssignError] = useState<string | null>(null);

  const handleOpenAssign = (course: TrainingCourse) => {
    setSelectedCourse(course);
    setPlans([]);
    setPlanSearch("");
    setPickedPlan(null);
    setSelectedPlanId("");
    setAssignError(null);
    setIsAssigning(true);
  };

  // Search the plans as the person types (after a short pause); a plan that can take the course is preselected when there is one
  useEffect(() => {
    if (!isAssigning) return;
    let current = true;
    const timer = setTimeout(
      async () => {
        const params = new URLSearchParams({ limit: String(ASSIGN_PLANS_LIMIT) });
        if (planSearch.trim()) params.set("search", planSearch.trim());
        try {
          const res = await fetch(`/api/plans?${params}`);
          if (!res.ok || !current) {
            await discardBody(res);
            return;
          }
          const found: DevelopmentPlan[] = await res.json();
          if (!current) return;
          setPlans(found);
          const first = found.find((p) => p.permissions?.canEditPlan) ?? found[0];
          if (first) {
            setSelectedPlanId((id) => id || String(first.id));
            setPickedPlan((picked) => picked ?? first);
          }
        } catch {
          /* the list stays as it was */
        }
      },
      planSearch ? 250 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [isAssigning, planSearch]);

  const handleAssignToPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !selectedPlanId || selectedBlocked || isNotInUse(selectedCourse)) return;

    try {
      setAssignError(null);
      setIsSubmitting(true);
      const res = await fetch(`/api/plans/${selectedPlanId}/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Formal Course: ${selectedCourse.title}`,
          frameworkCategory: "formal_10",
          description: `Enroll in and complete certification from ${selectedCourse.provider}. Skills: ${selectedCourse.skillsCovered || "Professional development"}.`,
          priority: "high",
          estimatedHours: selectedCourse.durationHours,
          cost: selectedCourse.cost,
          successCriteria: `Achieve passing certificate/credential from ${selectedCourse.provider}.`,
        }),
      });

      if (res.ok) {
        setSuccessToast(`"${selectedCourse.title}" successfully added to development plan!`);
        setTimeout(() => setSuccessToast(null), 3500);
        setIsAssigning(false);
        onCourseAddedToPlan();
      } else {
        // e.g. the plan was started meanwhile: the server says why
        const data = await res.json().catch(() => ({}));
        setAssignError(data.error ?? t.catalogAddFailed);
      }
    } catch (err) {
      console.error("Failed to assign course:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourse.title || !newCourse.provider) return;

    try {
      setIsSubmitting(true);
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCourse),
      });

      if (res.ok) {
        setIsCreatingCourse(false);
        setNewCourse({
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
        fetchCourses();
      }
    } catch (err) {
      console.error("Failed to add course:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const categories = ["all", "Leadership", "Tech & Engineering", "Product & Strategy", "Communication", "Data & AI"];

  const filtered = courses.filter((c) => {
    const matchesCat = selectedCategory === "all" || c.category === selectedCategory;
    const matchesSearch =
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.provider.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.skillsCovered && c.skillsCovered.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              <BookOpen className="w-4 h-4" />
            </span>
            <h2 className="text-xl font-bold text-slate-900">{t.catalogTitle}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            {t.catalogDesc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {successToast && (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> {successToast}
            </span>
          )}
          {isPrivilegedRole(role) && (
            <ExcelCatalogActions
              kind="courses"
              onImported={(message) => {
                setSuccessToast(message);
                fetchCourses();
                setTimeout(() => setSuccessToast(null), 4000);
              }}
            />
          )}
          {isPrivilegedRole(role) && (
            <button
              type="button"
              onClick={() => setIsCreatingCourse(true)}
              data-testid="add-course"
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t.addTrainingCourse}
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      {/* The domains wrap instead of scrolling sideways, and the search sits below them (as in the directory) */}
      <div className="flex flex-col items-start gap-3">
        <div
          data-testid="courses-filters"
          className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-medium w-full sm:w-fit max-w-full"
        >
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition ${
                selectedCategory === cat
                  ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {cat === "all" ? t.allDomains : courseCategoryLabel(t, cat)}
            </button>
          ))}
        </div>

        <div className="flex w-full items-center gap-2">
          <div className="relative w-full sm:w-64 text-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              data-testid="courses-search"
              placeholder={t.catSearchPh}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            />
          </div>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} testId="courses-view" />
        </div>
      </div>

      {/* Catalog Grid */}
      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-slate-500 space-y-2">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">{t.catLoading}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200">
          <BookOpen className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="font-semibold text-sm">{t.catNoMatch}</p>
        </div>
      ) : viewMode === "table" ? (
        <div data-testid="courses-table" className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-gray-800">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">{t.tblCourse}</th>
                <th scope="col" className="px-4 py-3">{t.tblCategory}</th>
                <th scope="col" className="px-4 py-3">{t.tblLevel}</th>
                <th scope="col" className="px-4 py-3">{t.tblProvider}</th>
                <th scope="col" className="px-4 py-3">{t.tblSkills}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((course) => (
                <tr key={course.id} data-testid={`course-row-${course.id}`} className="align-top hover:bg-slate-50 dark:hover:bg-white/5">
                  <td className="min-w-56 px-4 py-3">
                    <div className="font-bold text-slate-900">{course.title}<ValidityBadge item={course} testId={`validity-badge-course-${course.id}`} /></div>
                    {course.description && <div className="mt-0.5 line-clamp-2 max-w-md text-slate-500">{course.description}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{courseCategoryLabel(t, course.category)}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{course.level}</td>
                  <td className="px-4 py-3 font-semibold text-indigo-700 dark:text-indigo-300">{course.provider}</td>
                  <td className="px-4 py-3">
                    <div data-testid={`course-skills-${course.id}`} className="grid w-64 grid-cols-2 gap-1">
                      {(course.skillsCovered || "").split(",").map((s) => s.trim()).filter(Boolean).map((s, idx) => (
                        <span key={idx} className="break-words rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">{s}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      data-testid="course-assign"
                      disabled={isNotInUse(course)}
                      title={isNotInUse(course) ? t.courseNotInUseBlocked : undefined}
                      onClick={() => handleOpenAssign(course)}
                      className="inline-flex w-28 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-left font-bold leading-tight text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> <span>{t.addToEmployeePlan}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((course) => (
            <div
              key={course.id}
              className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-400/30 transition-all p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded">
                    {courseCategoryLabel(t, course.category)}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    {course.level}
                  </span>
                </div>

                <h3 className="font-bold text-slate-900 text-sm leading-snug mb-1">
                  {course.title}
                  <ValidityBadge item={course} testId={`validity-badge-course-${course.id}`} />
                </h3>

                <div className="flex items-center gap-1.5 text-xs text-indigo-700 dark:text-indigo-300 font-semibold mb-3">
                  <Building className="w-3.5 h-3.5" />
                  <span>{course.provider}</span>
                </div>

                <p className="text-xs text-slate-600 line-clamp-3 mb-4 leading-relaxed">
                  {course.description}
                </p>

                {course.skillsCovered && (
                  <div className="flex flex-wrap gap-1 mb-4">
                    {course.skillsCovered.split(",").map((s, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium"
                      >
                        {s.trim()}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-600 mb-3">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{course.durationHours} hours</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-bold text-slate-900">{formatMoney(course.cost)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="course-assign"
                  disabled={isNotInUse(course)}
                  title={isNotInUse(course) ? t.courseNotInUseBlocked : undefined}
                  onClick={() => handleOpenAssign(course)}
                  className="w-full py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold text-xs border border-indigo-200 dark:border-indigo-400/30 transition flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> {t.addToEmployeePlan}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assign to Plan Modal */}
      {isAssigning && selectedCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsAssigning(false)} labelledBy="dlg-catalog-assign-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-catalog-assign-title" className="font-bold text-slate-900 text-base">{t.catAddProgramTitle}</h3>
              <button
                type="button"
                onClick={() => setIsAssigning(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="bg-indigo-50/70 dark:bg-indigo-500/10 p-3 rounded-xl border border-indigo-100 dark:border-indigo-400/30 text-xs space-y-1">
              <span className="font-bold text-indigo-900 dark:text-indigo-300">{selectedCourse.title}</span>
              <p className="text-slate-600">{t.tblProvider}: {selectedCourse.provider} &bull; {t.cost}: {formatMoney(selectedCourse.cost)}</p>
            </div>

            <form onSubmit={handleAssignToPlan} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.catSelectPlan}</label>
                <input
                  type="text"
                  data-testid="assign-plan-search"
                  aria-label={t.searchPlaceholder}
                  placeholder={t.searchPlaceholder}
                  value={planSearch}
                  onChange={(e) => setPlanSearch(e.target.value)}
                  className="w-full mb-2 px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                />
                <select
                  required
                  data-testid="assign-plan-select"
                  value={selectedPlanId}
                  onChange={(e) => {
                    setSelectedPlanId(e.target.value);
                    setPickedPlan(listedPlans.find((p) => String(p.id) === e.target.value) ?? null);
                    setAssignError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                >
                  {listedPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.employeeName} — {p.title}
                      {p.permissions?.canEditPlan ? "" : ` (${statusLabels[p.status] ?? p.status})`}
                    </option>
                  ))}
                </select>
                <p data-testid="catalog-review-hint" className="mt-1 text-[11px] text-slate-500">
                  {editablePlans.length === 0 ? t.planReviewNoPlans : t.planReviewCatalogHint}
                </p>
                {selectedBlocked && selectedPlan && (
                  <p
                    role="alert"
                    data-testid="catalog-plan-blocked"
                    className="mt-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                  >
                    {selectedPlan.status === "completed" ? t.catalogAddBlockedClosed : t.catalogAddBlockedStarted}
                  </p>
                )}
                {assignError && (
                  <p role="alert" data-testid="catalog-assign-error" className="mt-2 text-[11px] font-semibold text-rose-600">
                    {assignError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAssigning(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedPlan || selectedBlocked}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Adding..." : t.catConfirmAttach}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      )}

      {/* Create New Course Modal */}
      {isCreatingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsCreatingCourse(false)} labelledBy="dlg-catalog-course-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-catalog-course-title" className="font-bold text-slate-900 text-base">{t.catAddCourseTitle}</h3>
              <button
                type="button"
                onClick={() => setIsCreatingCourse(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCourse} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.catCourseTitle}</label>
                <input
                  type="text"
                  required
                  placeholder={t.catCourseTitlePh}
                  value={newCourse.title}
                  onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.catProvider}</label>
                  <input
                    type="text"
                    required
                    placeholder={t.catProviderPh}
                    value={newCourse.provider}
                    onChange={(e) => setNewCourse({ ...newCourse, provider: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.admColDomainCategory}</label>
                  <select
                    value={newCourse.category}
                    onChange={(e) => setNewCourse({ ...newCourse, category: e.target.value })}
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
                  <label className="block font-medium text-slate-700 mb-1">{t.admDurationHours}</label>
                  <input
                    type="number"
                    value={newCourse.durationHours}
                    onChange={(e) => setNewCourse({ ...newCourse, durationHours: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{currencyLabel(t.catTuition)}</label>
                  <input
                    type="number"
                    value={newCourse.cost}
                    onChange={(e) => setNewCourse({ ...newCourse, cost: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.catSkillsCsv}</label>
                <input
                  type="text"
                  placeholder={t.catSkillsPh}
                  value={newCourse.skillsCovered}
                  onChange={(e) => setNewCourse({ ...newCourse, skillsCovered: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.catSyllabus}</label>
                <textarea
                  rows={2}
                  value={newCourse.description}
                  onChange={(e) => setNewCourse({ ...newCourse, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreatingCourse(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : t.catAddToCatalog}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      )}
    </div>
  );
}
