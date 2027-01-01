"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { discardBody } from "@/lib/http";
import { isCatalogEditorRole, isPrivilegedRole } from "@/lib/roles";
import { useSearchParams } from "next/navigation";
import { DevelopmentPlan, Department } from "@/types";
import { useApp } from "@/context/AppContext";
import AppFrame from "@/components/AppFrame";
import PageHeader from "@/components/PageHeader";
import ThemeScope from "@/components/ThemeScope";
import { canOpenSection, parseSectionTab, usesSidebarShell } from "@/lib/shell";
import { PlanCard } from "@/components/PlanCard";
import { PlanDetailModal } from "@/components/PlanDetailModal";
import { CreatePlanModal } from "@/components/CreatePlanModal";
import { AnalyticsView } from "@/components/AnalyticsView";
import { CompetencyMatrixView } from "@/components/CompetencyMatrixView";
import { CourseCatalogView } from "@/components/CourseCatalogView";
import { EmployeeDirectoryView } from "@/components/EmployeeDirectoryView";
import TalentView from "@/components/TalentView";
import { AdministrationView } from "@/components/AdministrationView";
import {
  Compass,
  Search,
  Filter,
  PlusCircle,
  LayoutGrid,
  List,
  CheckCircle2,
  Clock,
  TrendingUp,
  DollarSign,
  AlertCircle,
  Sparkles,
  Award,
  ArrowRight,
  Building,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";

/**
 * The home page, for every role: the plans (cards or table) and, through `?tab=`, the sections of HR, HR Development and
 * administrators (statistics, talent, competencies, catalog, personnel, administration; see canOpenSection in
 * src/lib/shell.ts) and of managers (talent). It owns the data the sections share: plans, departments, employees.
 */
/** Plans loaded at a time (and added by each "Show more"). */
const PLANS_PAGE_SIZE = 24;

/** The totals of GET /api/plans/summary. */
interface PlanSummary {
  total: number;
  active: number;
  completed: number;
  avgCompletion: number;
  budgetSpent: number;
}

export default function HRDevelopmentPlansPage() {
  const { user, role, t } = useApp();

  // The side navigation of the privileged roles (HR, HR Development, administrators) links to `/?tab=<section>` from other pages (e.g. the profile). For
  // anyone else the section is ignored (see currentTab below), so the first render is the same for every role.
  // useSearchParams (not window.location): during a client-side navigation the address is updated after the render.
  const searchParams = useSearchParams();
  const [selectedTab, setCurrentTab] = useState<string>(() => parseSectionTab(searchParams.get("tab")) ?? "plans");
  const [plans, setPlans] = useState<DevelopmentPlan[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  /** How many plans match the filters (the list below holds the pages loaded so far) and their totals, from the server. */
  const [plansTotal, setPlansTotal] = useState<number>(0);
  const [summary, setSummary] = useState<PlanSummary>({ total: 0, active: 0, completed: 0, avgCompletion: 0, budgetSpent: 0 });
  /** All the plans the person may view, whatever the filters (the count in the navigation). */
  const [navTotal, setNavTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters for Plans tab
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [appliedSearch, setAppliedSearch] = useState<string>(""); // the search text the list was asked for, after a short pause in typing
  const [selectedDeptId, setSelectedDeptId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [viewLayout, setViewLayout] = useState<"grid" | "table">("grid");

  // Modals
  // A plan can be opened from the address (?plan=12, used by the links in notifications and emails) or by the bell.
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(() => {
    const n = Number(searchParams.get("plan"));
    return Number.isInteger(n) && n > 0 ? n : null;
  });
  useEffect(() => {
    const open = (e: Event) => {
      const id = Number((e as CustomEvent).detail);
      if (Number.isInteger(id) && id > 0) setSelectedPlanId(id);
    };
    window.addEventListener("hrd:open-plan", open);
    return () => window.removeEventListener("hrd:open-plan", open);
  }, []);
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState<boolean>(false);

  // Plans are filtered, searched and paged by the server (GET /api/plans): a page at a time, more on request.
  const requestId = useRef(0);
  const filterQuery = () => {
    const params = new URLSearchParams();
    if (selectedDeptId !== "all") params.set("departmentId", selectedDeptId);
    if (selectedStatus !== "all") params.set("status", selectedStatus);
    if (appliedSearch.trim()) params.set("search", appliedSearch.trim());
    return params;
  };
  const filtersActive = selectedDeptId !== "all" || selectedStatus !== "all" || appliedSearch.trim() !== "";

  /** Loads the first page of the plans and their totals for the current filters (and the departments, for the privileged roles). */
  const fetchData = async () => {
    const mine = ++requestId.current;
    try {
      const params = filterQuery();
      const page = new URLSearchParams(params);
      page.set("limit", String(PLANS_PAGE_SIZE));
      const [plansRes, summaryRes, navRes] = await Promise.all([
        fetch(`/api/plans?${page}`),
        fetch(`/api/plans/summary?${params}`),
        filtersActive ? fetch("/api/plans/summary") : Promise.resolve(null),
      ]);
      if (mine !== requestId.current) {
        await discardBody(plansRes, summaryRes, navRes); // a newer search was asked for meanwhile
        return;
      }
      if (plansRes.ok) {
        setPlans(await plansRes.json());
        setPlansTotal(Number(plansRes.headers.get("x-total-count") ?? 0));
      }
      if (summaryRes.ok) {
        const data: PlanSummary = await summaryRes.json();
        setSummary(data);
        if (!filtersActive) setNavTotal(data.total);
      }
      if (navRes?.ok) setNavTotal((await navRes.json()).total);
    } catch (err) {
      console.error("Error loading plans:", err);
    } finally {
      if (mine === requestId.current) setLoading(false);
    }
  };

  /** Adds the next page of the same list. */
  const loadMorePlans = async () => {
    const mine = requestId.current;
    setLoadingMore(true);
    try {
      const page = filterQuery();
      page.set("limit", String(PLANS_PAGE_SIZE));
      page.set("offset", String(plans.length));
      const res = await fetch(`/api/plans?${page}`);
      if (res.ok && mine === requestId.current) {
        const more: DevelopmentPlan[] = await res.json();
        setPlans((current) => [...current, ...more.filter((m) => !current.some((c) => c.id === m.id))]);
      } else {
        await discardBody(res);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  // The departments (for the filter) are for the privileged roles.
  useEffect(() => {
    if (!isPrivilegedRole(role)) return;
    fetch("/api/departments")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setDepartments(data))
      .catch(() => {});
  }, [role]);

  // Typing in the search box asks the server after a short pause, not at every key.
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(searchQuery), searchQuery === appliedSearch ? 0 : 300);
    return () => clearTimeout(timer);
  }, [searchQuery, appliedSearch]);

  useEffect(() => {
    void (async () => {
      await fetchData();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, appliedSearch, selectedDeptId, selectedStatus]);

  // Only administrator and hr have the other sections (analytics, talent, matrix, catalog, directory), and only the
  // administrator has admin;
  // a manager has the talent section for their team.
  const currentTab = canOpenSection(role, selectedTab) ? selectedTab : "plans";

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Figures for the current filters, worked out by the server over all the matching plans (not only the pages loaded)
  const activeCount = summary.active;
  const avgCompletionRate = summary.avgCompletion;
  const totalBudgetSpent = summary.budgetSpent;

  // Find user's own active plan
  const myPlan = useMemo(() => {
    if (!user) return null;
    return plans.find((p) => p.employeeId === user.id) || null;
  }, [plans, user]);

  const withHeaderBar = !usesSidebarShell(role); // employees and managers: header bar under the navigation bar
  const plansTitle =
    role === "administrator"
      ? `${t.administratorRole} — Enterprise System Oversight`
      : role === "employee"
      ? `${t.employeeRole} — ${user?.name || "Alex Rivera"}`
      : role === "manager"
      ? `${t.managerRole} — Team Plans`
      : t.plansTab;
  const plansSubtitle = (
    <>
      {t.appSubtitle} &bull; {t.frameworkDescription}
    </>
  );
  const statBadges = (
      <div className="flex items-center gap-3 text-xs flex-wrap">
        <div className="bg-white dark:bg-gray-800 px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
          <span className="text-slate-500 font-medium">{t.activeGrowthPlans}:</span>
          <span className="font-bold text-indigo-700 dark:text-indigo-300">{activeCount}</span>
        </div>
        <div className="bg-white dark:bg-gray-800 px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
          <span className="text-slate-500 font-medium">{t.avgCompletion}:</span>
          <span className="font-bold text-emerald-700 dark:text-emerald-300">{avgCompletionRate}%</span>
        </div>
        <div className="bg-white dark:bg-gray-800 px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
          <span className="text-slate-500 font-medium">{t.budgetUtilized}:</span>
          <span className="font-bold text-slate-900">${totalBudgetSpent.toLocaleString()}</span>
        </div>
      </div>
  );

  return (
    <ThemeScope className="min-h-screen bg-canvas text-slate-900 flex flex-col font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-gray-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-gray-700 flex items-center gap-3 text-xs animate-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Navigation by role: navigation bar (employee, manager) or side navigation + top bar (HR, administrator) */}
      <AppFrame
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onOpenCreatePlan={() => setIsCreatePlanOpen(true)}
        totalPlansCount={navTotal}
      >

      {withHeaderBar && currentTab === "plans" && (
        <PageHeader title={plansTitle} subtitle={plansSubtitle}>
          {statBadges}
        </PageHeader>
      )}

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grow w-full">
        {/* Personal Employee Banner when in 'employee' role */}
        {role === "employee" && myPlan && currentTab === "plans" && (
          <div className="mb-8 bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white rounded-3xl p-6 shadow-xl border border-indigo-700/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-indigo-300 shadow-md"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-indigo-700 text-white font-bold flex items-center justify-center text-xl">
                  {user?.name?.charAt(0) || "A"}
                </div>
              )}
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  <Sparkles className="w-3 h-3" /> My Individual Development Roadmap (IDP)
                </span>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{myPlan.title}</h2>
                <p className="text-xs text-indigo-200 max-w-xl">
                  Target Trajectory: <strong className="text-amber-300">{myPlan.targetRole}</strong> &bull; Period: {myPlan.period}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-4 shrink-0">
              <div className="text-right">
                <div className="text-xs text-indigo-200">{t.overallProgress}</div>
                <div className="text-2xl font-black text-white">{myPlan.completionPercentage}%</div>
                <div className="text-[11px] text-emerald-300 font-medium">
                  {myPlan.managerSignoff ? "✓ Mgr Signed" : "Mgr Pending"} &bull;{" "}
                  {myPlan.employeeSignoff ? "✓ Emp Signed" : "Emp Pending"}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPlanId(myPlan.id)}
                className="px-4 py-2.5 rounded-xl bg-white text-indigo-900 hover:bg-indigo-50 font-bold text-xs shadow-md transition flex items-center gap-1.5"
              >
                <span>Open Roadmap Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: DEVELOPMENT PLANS DIRECTORY */}
        {currentTab === "plans" && (
          <div className="space-y-6">
            {/* Page title: employees and managers get it in the header bar under the navigation bar (PageHeader) */}
            {!withHeaderBar && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-black text-slate-900 tracking-tight">{plansTitle}</h1>
                  <p className="text-xs text-slate-500 mt-1">{plansSubtitle}</p>
                </div>
                {statBadges}
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 grow">
                {/* Search */}
                <div className="relative min-w-[200px] sm:min-w-[260px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    data-testid="plans-search"
                    placeholder={t.searchPlaceholder}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:bg-white dark:focus:bg-white/10 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                {/* Department Dropdown (in HR or Administrator view) */}
                {isPrivilegedRole(role) && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-medium">{t.deptFilter}</span>
                    <select
                      value={selectedDeptId}
                      onChange={(e) => setSelectedDeptId(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-medium focus:bg-white dark:focus:bg-white/10 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="all">{t.allDepts} ({departments.length})</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Status Dropdown */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">{t.statusFilter}</span>
                  <select
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-medium focus:bg-white dark:focus:bg-white/10 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden cursor-pointer"
                  >
                    <option value="all">{t.allStatuses}</option>
                    <option value="in_progress">{t.statusInProgress}</option>
                    <option value="under_review">{t.statusUnderReview}</option>
                    <option value="completed">{t.statusCompleted}</option>
                    <option value="draft">{t.statusDraft}</option>
                  </select>
                </div>
              </div>

              {/* View Layout Toggle */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  data-testid="plans-view-grid"
                  onClick={() => setViewLayout("grid")}
                  className={`p-1.5 rounded-lg transition ${
                    viewLayout === "grid" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-testid="plans-view-table"
                  onClick={() => setViewLayout("table")}
                  className={`p-1.5 rounded-lg transition ${
                    viewLayout === "table" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Dense Table View"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Content: Loading / Empty / Grid / Table */}
            {loading ? (
              <div className="py-24 flex flex-col items-center justify-center space-y-3 text-slate-500">
                <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-medium">{t.loadingDataBtn}</p>
              </div>
            ) : plans.length === 0 ? (
              <div className="p-16 text-center bg-white dark:bg-gray-800 rounded-2xl border border-dashed border-slate-200 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                  <Compass className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-slate-900 text-base">{t.noPlansFound}</h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">{t.noPlansDesc}</p>
                </div>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDeptId("all");
                      setSelectedStatus("all");
                      setSearchQuery("");
                    }}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-200 transition"
                  >
                    {t.resetFilters}
                  </button>
                  {isPrivilegedRole(role) && (
                    <button
                      type="button"
                      onClick={() => setIsCreatePlanOpen(true)}
                      className="px-4 py-2 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30 rounded-xl text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition"
                    >
                      + {t.newPlanBtn}
                    </button>
                  )}
                </div>
              </div>
            ) : viewLayout === "grid" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {plans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onSelect={(p) => setSelectedPlanId(p.id)}
                  />
                ))}
              </div>
            ) : (
              /* Dense Table View */
              <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table data-testid="plans-table" className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-3.5 px-4">{t.employeesTab}</th>
                        <th className="py-3.5 px-4">{t.deptFilter}</th>
                        <th className="py-3.5 px-4">{t.plansTab} & {t.targetRoleLabel}</th>
                        <th className="py-3.5 px-4">{t.statusFilter}</th>
                        <th className="py-3.5 px-4">{t.goalCompletion}</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {plans.map((plan) => (
                        <tr
                          key={plan.id}
                          data-testid={`plan-row-${plan.id}`}
                          onClick={() => setSelectedPlanId(plan.id)}
                          className="hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10 transition cursor-pointer"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {plan.employeeAvatar ? (
                                <img
                                  src={plan.employeeAvatar}
                                  alt=""
                                  className="w-8 h-8 rounded-full object-cover"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center text-xs">
                                  {plan.employeeName?.charAt(0)}
                                </div>
                              )}
                              <div>
                                <span className="font-bold text-slate-900 block">{plan.employeeName}</span>
                                <span className="text-[11px] text-slate-500">{plan.employeeTitle}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-600">{plan.departmentName}</td>
                          <td className="py-3 px-4 max-w-xs">
                            <span className="font-semibold text-slate-900 block truncate">{plan.title}</span>
                            <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">➔ {plan.targetRole}</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-slate-100 text-slate-700">
                              {plan.status.replace("_", " ")}
                            </span>
                          </td>
                          <td data-testid={`plan-completion-${plan.id}`} className="py-3 px-4 font-bold text-slate-800">{plan.completionPercentage}%</td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPlanId(plan.id);
                              }}
                              className="font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 text-xs"
                            >
                              {t.viewRoadmap} ➔
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!loading && plans.length > 0 && (
              <div className="flex flex-col items-center gap-2 pt-2" data-testid="plans-paging">
                <p className="text-xs text-slate-500" data-testid="plans-shown">
                  {t.plansShownOf.replace("{shown}", String(plans.length)).replace("{total}", String(plansTotal))}
                </p>
                {plans.length < plansTotal && (
                  <button
                    type="button"
                    data-testid="plans-load-more"
                    disabled={loadingMore}
                    onClick={loadMorePlans}
                    className="px-5 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition cursor-pointer"
                  >
                    {loadingMore ? t.loadingDataBtn : t.plansLoadMore}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: 70-20-10 & EXECUTIVE ANALYTICS */}
        {currentTab === "analytics" && <AnalyticsView />}

        {/* TALENT: 9-box, retention risk, pools and succession (managers: their team) */}
        {currentTab === "talent" && <TalentView departments={departments} />}

        {/* TAB 3: SKILLS & COMPETENCY MATRIX */}
        {currentTab === "competencies" && <CompetencyMatrixView />}

        {/* TAB 4: LEARNING & CERTIFICATION CATALOG */}
        {currentTab === "catalog" && (
          <CourseCatalogView
            onCourseAddedToPlan={() => {
              fetchData();
              showToast("Course attached to development plan successfully!");
            }}
          />
        )}

        {/* TAB 5: TALENT DIRECTORY */}
        {currentTab === "employees" && (
          <EmployeeDirectoryView
            departments={departments}
            onSelectEmployeePlan={(planId) => setSelectedPlanId(planId)}
            onOpenCreatePlanForEmployee={(empId) => {
              setIsCreatePlanOpen(true);
            }}
            onEmployeeCreated={() => {
              fetchData();
              showToast("New employee added to the talent directory!");
            }}
          />
        )}

        {/* TAB 6: ADMINISTRATION SECTION - Administrator (everything) and HR Development (the catalogs) */}
        {currentTab === "admin" && (
          isCatalogEditorRole(role) ? (
            <AdministrationView
              departments={departments}
              onDataChanged={() => {
                fetchData();
                showToast("Administration table updated successfully!");
              }}
            />
          ) : (
            <div className="p-12 text-center bg-white dark:bg-gray-800 rounded-3xl border border-rose-200 dark:border-rose-400/30 shadow-sm space-y-4 max-w-lg mx-auto my-12 animate-in fade-in duration-200">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Access Restricted</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  {t.adminRestrictedNotice}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurrentTab("plans")}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition cursor-pointer"
              >
                {t.backToDashboard}
              </button>
            </div>
          )
        )}
      </main>
      </AppFrame>

      {/* Plan Details Modal / Drawer */}
      {selectedPlanId && (
        <PlanDetailModal
          planId={selectedPlanId}
          onClose={() => setSelectedPlanId(null)}
          onPlanUpdated={() => {
            fetchData();
          }}
        />
      )}

      {/* Create Plan Wizard Modal */}
      <CreatePlanModal
        isOpen={isCreatePlanOpen}
        onClose={() => setIsCreatePlanOpen(false)}
        onPlanCreated={() => {
          fetchData();
          showToast(t.npCreated);
        }}
      />
    </ThemeScope>
  );
}
