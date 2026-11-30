"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { DevelopmentPlan, Department, Employee } from "@/types";
import { useApp } from "@/context/AppContext";
import { Navbar } from "@/components/Navbar";
import { PlanCard } from "@/components/PlanCard";
import { PlanDetailModal } from "@/components/PlanDetailModal";
import { CreatePlanModal } from "@/components/CreatePlanModal";
import { AnalyticsView } from "@/components/AnalyticsView";
import { CompetencyMatrixView } from "@/components/CompetencyMatrixView";
import { CourseCatalogView } from "@/components/CourseCatalogView";
import { EmployeeDirectoryView } from "@/components/EmployeeDirectoryView";
import { AdministrationView } from "@/components/AdministrationView";
import { LaravelVersionView } from "@/components/LaravelVersionView";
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
  RefreshCw,
  Sparkles,
  Award,
  ArrowRight,
  UserCheck,
  Building,
  LogIn,
  ShieldCheck,
  User,
  ArrowUpRight,
  Globe,
  Settings,
} from "lucide-react";

export default function HRDevelopmentPlansPage() {
  const { user, role, setRole, t } = useApp();

  const [currentTab, setCurrentTab] = useState<string>("plans");
  const [plans, setPlans] = useState<DevelopmentPlan[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSeeding, setIsSeeding] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters for Plans tab
  const [searchQuery, setSearchQuery] = useState<string>("" );
  const [selectedDeptId, setSelectedDeptId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [viewLayout, setViewLayout] = useState<"grid" | "table">("grid");

  // Modals
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState<boolean>(false);

  // Load all initial data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [plansRes, deptsRes, empsRes] = await Promise.all([
        fetch("/api/plans"),
        fetch("/api/departments"),
        fetch("/api/employees"),
      ]);

      if (plansRes.ok) {
        const plansData = await plansRes.json();
        setPlans(plansData);
      }
      if (deptsRes.ok) {
        const deptsData = await deptsRes.json();
        setDepartments(deptsData);
      }
      if (empsRes.ok) {
        const empsData = await empsRes.json();
        setEmployees(empsData);
      }
    } catch (err) {
      console.error("Error loading application data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Protect admin tab: only administrator and hr_director can access admin section
  useEffect(() => {
    if (role !== "administrator" && role !== "hr_director" && currentTab === "admin") {
      setCurrentTab("plans");
    }
  }, [role, currentTab]);

  // Trigger Seeding
  const handleSeedData = async () => {
    try {
      setIsSeeding(true);
      const res = await fetch("/api/seed", { method: "POST" });
      if (res.ok) {
        showToast("Demo HR development plans and competencies successfully reloaded!");
        await fetchData();
      }
    } catch (err) {
      console.error("Seeding error:", err);
    } finally {
      setIsSeeding(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Filter plans based on Role View and Selected Filters
  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      // Role View filtering
      if (role === "manager") {
        // Sarah Jenkins manages Engineering & DevOps (Alex Rivera, Jordan Hayes)
        const isDirectReport =
          p.mentorName?.includes("Sarah") ||
          p.employeeName?.includes("Alex") ||
          p.employeeName?.includes("Jordan") ||
          p.departmentCode === "ENG";
        if (!isDirectReport) return false;
      } else if (role === "employee") {
        // Filter to logged-in user if available, or default demo employee Alex Rivera
        const targetName = user?.name || "Alex Rivera";
        const isMatched = p.employeeName?.toLowerCase().includes(targetName.toLowerCase().split(" ")[0]);
        if (!isMatched && !p.employeeName?.includes("Alex")) return false;
      }

      // Department filter
      if (selectedDeptId !== "all" && String(p.departmentId) !== selectedDeptId) {
        return false;
      }

      // Status filter
      if (selectedStatus !== "all" && p.status !== selectedStatus) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = p.title.toLowerCase().includes(q);
        const matchesEmployee = (p.employeeName || "").toLowerCase().includes(q);
        const matchesRole = p.targetRole.toLowerCase().includes(q);
        const matchesDept = (p.departmentName || "").toLowerCase().includes(q);
        if (!matchesTitle && !matchesEmployee && !matchesRole && !matchesDept) {
          return false;
        }
      }

      return true;
    });
  }, [plans, role, user, selectedDeptId, selectedStatus, searchQuery]);

  // Aggregate stats for current filter
  const activeCount = filteredPlans.filter((p) => p.status === "in_progress" || p.status === "under_review").length;
  const completedCount = filteredPlans.filter((p) => p.status === "completed").length;
  const avgCompletionRate =
    filteredPlans.length > 0
      ? Math.round(filteredPlans.reduce((sum, p) => sum + p.completionPercentage, 0) / filteredPlans.length)
      : 0;
  const totalBudgetSpent = filteredPlans.reduce((sum, p) => sum + (p.budgetSpent || p.calculatedBudgetSpent || 0), 0);

  // Find user's own active plan
  const myPlan = useMemo(() => {
    if (!user) return null;
    return (
      plans.find(
        (p) =>
          (user.email && p.employeeEmail === user.email) ||
          (user.name && p.employeeName?.toLowerCase() === user.name.toLowerCase())
      ) ||
      (user.name?.includes("Alex") ? plans.find((p) => p.employeeName?.includes("Alex")) : null) ||
      null
    );
  }, [plans, user]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-3 text-xs animate-in slide-in-from-bottom-5">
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

      {/* Main App Navbar */}
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onOpenCreatePlan={() => setIsCreatePlanOpen(true)}
        onSeedData={handleSeedData}
        isSeeding={isSeeding}
        totalPlansCount={plans.length}
      />

      {/* User Welcome & Persona Strip */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-indigo-100 px-4 py-2.5 text-xs border-b border-indigo-900 shadow-xs">
        <div className="max-w-7xl mx-auto w-full flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <span className="flex items-center gap-1.5 font-bold text-white bg-indigo-600/40 px-2 py-0.5 rounded-lg border border-indigo-400/30">
                  {role === "administrator" ? (
                    <Settings className="w-3.5 h-3.5 text-purple-300" />
                  ) : role === "hr_director" ? (
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-300" />
                  ) : role === "manager" ? (
                    <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                  ) : (
                    <User className="w-3.5 h-3.5 text-emerald-300" />
                  )}
                  <span>
                    {role === "administrator"
                      ? t.administratorRole
                      : role === "hr_director"
                      ? t.hrDirectorRole
                      : role === "manager"
                      ? t.managerRole
                      : t.employeeRole}
                  </span>
                </span>
                <span className="text-slate-300">
                  {t.loggedInAs}: <strong className="text-white">{user.name}</strong> ({user.title} &bull; {user.departmentName || "Engineering"})
                </span>
              </>
            ) : (
              <span className="text-slate-300">
                {t.loginRequiredNotice}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/profile"
              className="flex items-center gap-1 text-indigo-200 hover:text-white underline font-semibold transition"
            >
              <Globe className="w-3.5 h-3.5 text-indigo-300" />
              <span>{t.profileTitle}</span>
            </Link>

            <Link
              href="/login"
              className="flex items-center gap-1 text-indigo-200 hover:text-white underline font-semibold transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{user ? t.switchAccount : t.signInBtn}</span>
            </Link>

            {role !== "administrator" && (
              <button
                type="button"
                onClick={() => setRole("administrator")}
                className="text-[11px] text-purple-300 hover:text-purple-200 font-medium border border-purple-500/40 px-2.5 py-0.5 rounded-lg transition cursor-pointer"
              >
                Switch to Administrator
              </button>
            )}
          </div>
        </div>
      </div>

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
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                  {role === "administrator"
                    ? `${t.administratorRole} — Enterprise System Oversight`
                    : role === "employee"
                    ? `${t.employeeRole} — ${user?.name || "Alex Rivera"}`
                    : role === "manager"
                    ? `${t.managerRole} — Team Plans`
                    : t.plansTab}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  {t.appSubtitle} &bull; {t.frameworkDescription}
                </p>
              </div>

              {/* Quick Stat Badges */}
              <div className="flex items-center gap-3 text-xs flex-wrap">
                <div className="bg-white px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
                  <span className="text-slate-500 font-medium">{t.activeGrowthPlans}:</span>
                  <span className="font-bold text-indigo-700">{activeCount}</span>
                </div>
                <div className="bg-white px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
                  <span className="text-slate-500 font-medium">{t.avgCompletion}:</span>
                  <span className="font-bold text-emerald-700">{avgCompletionRate}%</span>
                </div>
                <div className="bg-white px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-2">
                  <span className="text-slate-500 font-medium">{t.budgetUtilized}:</span>
                  <span className="font-bold text-slate-900">${totalBudgetSpent.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 grow">
                {/* Search */}
                <div className="relative min-w-[200px] sm:min-w-[260px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder={t.searchPlaceholder}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                {/* Department Dropdown (in HR Director or Administrator view) */}
                {(role === "hr_director" || role === "administrator") && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-medium">{t.deptFilter}</span>
                    <select
                      value={selectedDeptId}
                      onChange={(e) => setSelectedDeptId(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-medium focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden cursor-pointer"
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
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-medium focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden cursor-pointer"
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
                  onClick={() => setViewLayout("grid")}
                  className={`p-1.5 rounded-lg transition ${
                    viewLayout === "grid" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout("table")}
                  className={`p-1.5 rounded-lg transition ${
                    viewLayout === "table" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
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
            ) : filteredPlans.length === 0 ? (
              <div className="p-16 text-center bg-white rounded-2xl border border-dashed border-slate-200 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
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
                  {(role === "administrator" || role === "hr_director") && (
                    <button
                      type="button"
                      onClick={() => setIsCreatePlanOpen(true)}
                      className="px-4 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-semibold hover:bg-indigo-100 transition"
                    >
                      + {t.newPlanBtn}
                    </button>
                  )}
                </div>
              </div>
            ) : viewLayout === "grid" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredPlans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onSelect={(p) => setSelectedPlanId(p.id)}
                  />
                ))}
              </div>
            ) : (
              /* Dense Table View */
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-3.5 px-4">{t.employeesTab}</th>
                        <th className="py-3.5 px-4">{t.plansTab} & {t.targetRoleLabel}</th>
                        <th className="py-3.5 px-4">{t.deptFilter}</th>
                        <th className="py-3.5 px-4">Period</th>
                        <th className="py-3.5 px-4">{t.statusFilter}</th>
                        <th className="py-3.5 px-4">{t.goalCompletion}</th>
                        <th className="py-3.5 px-4">{t.trainingBudget}</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPlans.map((plan) => (
                        <tr
                          key={plan.id}
                          onClick={() => setSelectedPlanId(plan.id)}
                          className="hover:bg-indigo-50/40 transition cursor-pointer"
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
                                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs">
                                  {plan.employeeName?.charAt(0)}
                                </div>
                              )}
                              <div>
                                <span className="font-bold text-slate-900 block">{plan.employeeName}</span>
                                <span className="text-[11px] text-slate-500">{plan.employeeTitle}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <span className="font-semibold text-slate-900 block truncate">{plan.title}</span>
                            <span className="text-[11px] text-indigo-700 font-medium">➔ {plan.targetRole}</span>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-600">{plan.departmentName}</td>
                          <td className="py-3 px-4 text-slate-500">{plan.period}</td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-slate-100 text-slate-700">
                              {plan.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800">{plan.completionPercentage}%</span>
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-indigo-600 rounded-full"
                                  style={{ width: `${plan.completionPercentage}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            ${plan.budgetSpent || 0} / ${plan.budgetAllocated}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPlanId(plan.id);
                              }}
                              className="font-bold text-indigo-600 hover:text-indigo-800 text-xs"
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
          </div>
        )}

        {/* TAB 2: 70-20-10 & EXECUTIVE ANALYTICS */}
        {currentTab === "analytics" && <AnalyticsView />}

        {/* TAB 3: SKILLS & COMPETENCY MATRIX */}
        {currentTab === "competencies" && <CompetencyMatrixView employees={employees} />}

        {/* TAB 4: LEARNING & CERTIFICATION CATALOG */}
        {currentTab === "catalog" && (
          <CourseCatalogView
            plans={plans}
            onCourseAddedToPlan={() => {
              fetchData();
              showToast("Course attached to development plan successfully!");
            }}
          />
        )}

        {/* TAB 5: TALENT DIRECTORY */}
        {currentTab === "employees" && (
          <EmployeeDirectoryView
            employees={employees}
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

        {/* TAB: LARAVEL VERSION (OPZIONE B) */}
        {currentTab === "laravel" && <LaravelVersionView />}

        {/* TAB 6: ADMINISTRATION SECTION - Restricted exclusively to administrator and hr_director roles */}
        {currentTab === "admin" && (
          (role === "administrator" || role === "hr_director") ? (
            <AdministrationView
              departments={departments}
              onDataChanged={() => {
                fetchData();
                showToast("Administration table updated successfully!");
              }}
            />
          ) : (
            <div className="p-12 text-center bg-white rounded-3xl border border-rose-200 shadow-sm space-y-4 max-w-lg mx-auto my-12 animate-in fade-in duration-200">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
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
        employees={employees}
        onPlanCreated={() => {
          fetchData();
          showToast("Development plan created successfully!");
        }}
      />
    </div>
  );
}
