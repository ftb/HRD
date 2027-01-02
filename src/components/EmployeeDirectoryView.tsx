"use client";

import { DialogPanel } from "@/components/DialogPanel";
import React, { useEffect, useRef, useState } from "react";
import { discardBody } from "@/lib/http";
import { isPrivilegedRole } from "@/lib/roles";
import { Employee, Department, DevelopmentPlan } from "@/types";
import {
  Users,
  Search,
  Filter,
  Plus,
  Mail,
  Briefcase,
  UserCheck,
  KeyRound,
  UserCog,
  Monitor,
  Award,
  ArrowRight,
  TrendingUp,
  FileText,
  MapPin,
  Phone,
  BadgeCheck,
  GraduationCap,
  Languages,
  Printer,
  X,
  ExternalLink,
} from "lucide-react";

/**
 * `departments` are already loaded by the page; the people are searched, filtered by department and paged by the server (GET /api/employees), a page at a time with "Show more". The callbacks open a plan, start a new one for the person, or tell the page that a person was added.
 */
interface EmployeeDirectoryViewProps {
  departments: Department[];
  onSelectEmployeePlan: (planId: number) => void;
  onOpenCreatePlanForEmployee: (employeeId: number) => void;
  onEmployeeCreated: () => void;
}

import { useApp } from "@/context/AppContext";
import { ROLES, type Role } from "@/lib/roles";
import { SessionsPanel } from "@/components/SessionsPanel";
import { EmployeePicker } from "@/components/EmployeePicker";
import PotentialAssessmentPanel from "@/components/PotentialAssessmentPanel";
import TalentRatingPanel from "@/components/TalentRatingPanel";
import AiSummaryButton from "@/components/AiSummaryButton";
import ViewModeToggle, { useViewMode } from "@/components/ViewModeToggle";

/** People loaded at a time (and added by each "Show more"). */
const DIRECTORY_PAGE_SIZE = 30;

/**
 * The personnel directory (grid or table): search and department filter, a person\'s profile / CV with their plans, and the creation of people. Privileged roles (administrator, HR, HR Development) can also reset a password and see sessions, the potential assessment and the talent rating; only administrators change roles.
 */
export function EmployeeDirectoryView({
  departments,
  onSelectEmployeePlan,
  onOpenCreatePlanForEmployee,
  onEmployeeCreated,
}: EmployeeDirectoryViewProps) {
  const { t, role, user } = useApp();
  const canManage = isPrivilegedRole(role);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [appliedSearch, setAppliedSearch] = useState<string>(""); // what the list was asked for, after a short pause in typing
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [total, setTotal] = useState<number>(0); // people matching the search and department
  const [allCount, setAllCount] = useState<number>(0); // everybody, for the "All Departments" button
  const [listLoading, setListLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const listRequest = useRef(0);
  const [viewMode, setViewMode] = useViewMode("directory");
  const [selectedDeptId, setSelectedDeptId] = useState<string>("all");
  const [selectedCvEmployee, setSelectedCvEmployee] = useState<Employee | null>(null);

  // New employee modal
  const [isAddingEmp, setIsAddingEmp] = useState<boolean>(false);
  const [empForm, setEmpForm] = useState({
    name: "",
    email: "",
    departmentId: departments[0]?.id ? String(departments[0].id) : "",
    title: "",
    level: "Mid-Level",
    managerId: "",
    bio: "",
  });
  const [managerChoice, setManagerChoice] = useState<Employee | null>(null); // the direct manager picked in the new-person form
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [sessionsOf, setSessionsOf] = useState<Employee | null>(null);
  // The role is the administrator's to give (not their own): a small dialog with the roles.
  const canChangeRole = role === "administrator";
  const [roleOf, setRoleOf] = useState<Employee | null>(null);
  const [roleChoice, setRoleChoice] = useState<Role>("employee");
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const roleName = (r: Role) =>
    r === "administrator" ? t.administratorRole : r === "hr_development" ? t.hrDevelopmentRole : r === "hr" ? t.hrRole : r === "manager" ? t.managerRole : t.roleNameEmployee;
  const openRole = (emp: Employee) => {
    setRoleOf(emp);
    setRoleChoice((emp.role as Role) ?? "employee");
    setRoleError(null);
  };
  const saveRole = async () => {
    if (!roleOf) return;
    setRoleBusy(true);
    setRoleError(null);
    try {
      const res = await fetch(`/api/employees/${roleOf.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: roleChoice }) });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setRoleError(data.error ?? "Error");
        return;
      }
      setRoleOf(null);
      await reload();
      onEmployeeCreated();
    } finally {
      setRoleBusy(false);
    }
  };
  const [resetResult, setResetResult] = useState<{ name: string; password: string } | null>(null);

  const handleResetPassword = async (emp: Employee) => {
    if (!window.confirm(`${emp.name}\n\n${t.resetPasswordConfirm}`)) return;
    try {
      const res = await fetch(`/api/employees/${emp.id}/reset-password`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.temporaryPassword) {
        setResetResult({ name: emp.name, password: data.temporaryPassword });
      } else {
        window.alert(data.error || "Error");
      }
    } catch {
      window.alert("Error");
    }
  };

  const listQuery = (offset: number) => {
    const params = new URLSearchParams({ limit: String(DIRECTORY_PAGE_SIZE), offset: String(offset) });
    if (selectedDeptId !== "all") params.set("departmentId", selectedDeptId);
    if (appliedSearch.trim()) params.set("search", appliedSearch.trim());
    return params;
  };

  /** The first page for the current search and department (again, after a person was added or changed). */
  const reload = async () => {
    const mine = ++listRequest.current;
    try {
      const res = await fetch(`/api/employees?${listQuery(0)}`);
      if (mine !== listRequest.current || !res.ok) {
        await discardBody(res);
        return;
      }
      const rows: Employee[] = await res.json();
      const count = Number(res.headers.get("x-total-count") ?? rows.length);
      setEmployees(rows);
      setTotal(count);
      if (selectedDeptId === "all" && !appliedSearch.trim()) setAllCount(count);
    } finally {
      if (mine === listRequest.current) setListLoading(false);
    }
  };

  const loadMore = async () => {
    const mine = listRequest.current;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/employees?${listQuery(employees.length)}`);
      if (res.ok && mine === listRequest.current) {
        const more: Employee[] = await res.json();
        setEmployees((current) => [...current, ...more.filter((m) => !current.some((c) => c.id === m.id))]);
      } else {
        await discardBody(res);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  // Typing in the search box asks the server after a short pause, not at every key.
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(searchQuery), searchQuery === appliedSearch ? 0 : 300);
    return () => clearTimeout(timer);
  }, [searchQuery, appliedSearch]);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedSearch, selectedDeptId]);

  const filteredEmployees = employees;

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.name || !empForm.email || !empForm.title) return;

    try {
      setIsSubmitting(true);
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(empForm),
      });

      if (res.ok) {
        setIsAddingEmp(false);
        setEmpForm({
          name: "",
          email: "",
          departmentId: departments[0]?.id ? String(departments[0].id) : "",
          title: "",
          level: "Mid-Level",
          managerId: "",
          bio: "",
        });
        setManagerChoice(null);
        await reload();
        onEmployeeCreated();
      }
    } catch (err) {
      console.error("Failed to create employee:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
              <Users className="w-4 h-4" />
            </span>
            <h2 className="text-xl font-bold text-slate-900">{t.talentDirectoryTitle}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            {t.talentDirectoryDesc}
          </p>
        </div>

        {canManage && (
          <button
            data-testid="add-employee"
            type="button"
            onClick={() => setIsAddingEmp(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> {t.addTeamMember}
          </button>
        )}
      </div>

      {/* Filters (they wrap instead of scrolling) and, below them, the search */}
      <div className="flex flex-col items-start gap-3">
        <div
          data-testid="directory-filters"
          className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-medium w-full sm:w-fit max-w-full"
        >
          <button
            type="button"
            onClick={() => setSelectedDeptId("all")}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition ${
              selectedDeptId === "all"
                ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All Departments ({allCount})
          </button>
          {departments.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDeptId(String(d.id))}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition ${
                selectedDeptId === String(d.id)
                  ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>

        <div className="flex w-full items-center gap-2">
          <div className="relative w-full sm:w-72 text-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              data-testid="directory-search"
              placeholder="Search by name, title, email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            />
          </div>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} testId="directory-view" />
        </div>
      </div>

      {/* Employee Cards Grid */}
      {filteredEmployees.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200">
          <Users className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="font-semibold text-sm">No employees match your search.</p>
        </div>
      ) : viewMode === "table" ? (
        <div data-testid="directory-table" className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-gray-800">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="w-[32%] min-w-80 px-4 py-3">{t.tblName}</th>
                <th scope="col" className="px-4 py-3">{t.tblDepartment}</th>
                <th scope="col" className="px-4 py-3">{t.tblLevel}</th>
                <th scope="col" className="px-4 py-3">{t.tblManager}</th>
                <th scope="col" className="w-36 max-w-36 px-4 py-3">{t.tblRoadmap}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEmployees.map((emp) => (
                <tr key={emp.id} data-testid={`directory-row-${emp.id}`} className="hover:bg-slate-50 dark:hover:bg-white/5">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {emp.avatarUrl ? (
                        <img src={emp.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full border border-indigo-100 object-cover dark:border-indigo-400/30" />
                      ) : (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">{emp.name.charAt(0)}</div>
                      )}
                      <div>
                        <div className="font-bold text-slate-900">{emp.name}</div>
                        <div className="text-slate-500">{emp.title}</div>
                        {emp.deactivatedAt != null && (
                          <span data-testid="deactivated-badge" className="mt-0.5 inline-block rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                            {t.accountDeactivatedBadge}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{emp.departmentName || "—"}</td>
                  <td className="px-4 py-3 text-slate-700">{emp.level}</td>
                  <td className="px-4 py-3 text-slate-700">{emp.managerName || "—"}</td>
                  <td className="w-36 max-w-36 px-4 py-3">
                    {emp.activePlan ? (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-indigo-900 dark:text-indigo-300" title={emp.activePlan.targetRole}>{emp.activePlan.targetRole}</span>
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">{emp.activePlan.completionPercentage}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-indigo-200/50 dark:bg-indigo-500/30">
                          <div className="h-full rounded-full bg-indigo-600" style={{ width: `${emp.activePlan.completionPercentage}%` }} />
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400 italic">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {canManage && (
                        <button type="button" data-testid={`reset-password-${emp.id}`} onClick={() => handleResetPassword(emp)} title={t.resetPasswordBtn} aria-label={t.resetPasswordBtn} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-white/5 dark:hover:text-rose-400">
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      {canChangeRole && (
                        <button type="button" data-testid={`role-${emp.id}`} onClick={() => openRole(emp)} title={t.changeRoleBtn} aria-label={t.changeRoleBtn} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-white/5 dark:hover:text-indigo-400">
                          <UserCog className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      {canManage && (
                        <button type="button" data-testid={`sessions-${emp.id}`} onClick={() => setSessionsOf(emp)} title={t.sessionsBtn} aria-label={t.sessionsBtn} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-white/5 dark:hover:text-indigo-400">
                          <Monitor className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button type="button" data-testid={`cv-${emp.id}`} onClick={() => setSelectedCvEmployee(emp)} title="View Complete Curriculum Vitae" aria-label="View Complete Curriculum Vitae" className="rounded-md p-1.5 text-indigo-600 hover:bg-slate-100 dark:text-indigo-400 dark:hover:bg-white/5">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {emp.activePlan ? (
                        <button type="button" onClick={() => onSelectEmployeePlan(emp.activePlan!.id)} className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 font-bold text-indigo-600 hover:bg-slate-100 dark:text-indigo-400 dark:hover:bg-white/5">
                          View Roadmap <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : canManage ? (
                        <button type="button" onClick={() => onOpenCreatePlanForEmployee(emp.id)} className="whitespace-nowrap rounded-md px-2 py-1.5 font-bold text-indigo-600 hover:bg-slate-100 dark:text-indigo-400 dark:hover:bg-white/5">
                          + Create Roadmap
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredEmployees.map((emp) => {
            const hasPlan = Boolean(emp.activePlan);

            return (
              <div
                key={emp.id}
                className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-400/30 transition-all p-5 flex flex-col justify-between"
              >
                <div>
                  {/* Top Bar */}
                  <div className="flex items-start gap-3 mb-3">
                    {emp.avatarUrl ? (
                      <img
                        src={emp.avatarUrl}
                        alt={emp.name}
                        className="w-12 h-12 rounded-full object-cover border-2 border-indigo-100 dark:border-indigo-400/30 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center shrink-0">
                        {emp.name.charAt(0)}
                      </div>
                    )}
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{emp.name}</h4>
                      <p className="text-xs text-slate-500 leading-snug">{emp.title}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                          {emp.departmentName || "Department"}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {emp.level}
                        </span>
                        {emp.deactivatedAt != null && (
                          <span data-testid="deactivated-badge" className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300">
                            {t.accountDeactivatedBadge}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {emp.bio && (
                    <p className="text-xs text-slate-600 line-clamp-2 mb-3 bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {emp.bio}
                    </p>
                  )}

                  {emp.managerName && (
                    <div className="text-xs text-slate-500 flex items-center gap-1 mb-3">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                      <span>Manager: <strong className="text-slate-700">{emp.managerName}</strong></span>
                    </div>
                  )}

                  {/* Active Plan Preview */}
                  {hasPlan && emp.activePlan ? (
                    <div className="p-3 bg-indigo-50/60 dark:bg-indigo-500/10 rounded-xl border border-indigo-100 dark:border-indigo-400/30 space-y-2 mb-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-indigo-900 dark:text-indigo-300 truncate flex items-center gap-1">
                          <Award className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          {emp.activePlan.targetRole}
                        </span>
                        <span className="font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                          {emp.activePlan.completionPercentage}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-indigo-200/50 dark:bg-indigo-500/30 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${emp.activePlan.completionPercentage}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 mb-3 text-center">
                      No active growth roadmap assigned
                    </div>
                  )}
                </div>

                {/* Footer action */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  {canManage && (
                    <button
                      type="button"
                      data-testid={`reset-password-${emp.id}`}
                      onClick={() => handleResetPassword(emp)}
                      className="flex items-center gap-1 font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition p-1 cursor-pointer"
                      title={t.resetPasswordBtn}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{t.resetPasswordBtn}</span>
                    </button>
                  )}
                  {canChangeRole && (
                    <button
                      type="button"
                      data-testid={`role-${emp.id}`}
                      onClick={() => openRole(emp)}
                      className="flex items-center gap-1 font-semibold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition p-1 cursor-pointer"
                      title={t.changeRoleBtn}
                    >
                      <UserCog className="w-3.5 h-3.5" />
                      <span>{t.changeRoleBtn}</span>
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      data-testid={`sessions-${emp.id}`}
                      onClick={() => setSessionsOf(emp)}
                      className="flex items-center gap-1 font-semibold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition p-1 cursor-pointer"
                      title={t.sessionsBtn}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      <span>{t.sessionsBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedCvEmployee(emp)}
                    data-testid={`cv-${emp.id}`}
                    className="flex items-center gap-1 font-semibold text-slate-600 hover:text-indigo-600 dark:hover:text-indigo-400 transition p-1 cursor-pointer"
                    title="View Complete Curriculum Vitae"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>View CV</span>
                  </button>

                  {hasPlan && emp.activePlan ? (
                    <button
                      type="button"
                      onClick={() => onSelectEmployeePlan(emp.activePlan!.id)}
                      className="flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition cursor-pointer"
                    >
                      View Roadmap <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : canManage ? (
                    <button
                      type="button"
                      onClick={() => onOpenCreatePlanForEmployee(emp.id)}
                      className="flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition cursor-pointer"
                    >
                      + Create Roadmap
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">No Active Plan</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!listLoading && filteredEmployees.length > 0 && (
        <div className="flex flex-col items-center gap-2" data-testid="directory-paging">
          <p className="text-xs text-slate-500" data-testid="directory-shown">
            {t.peopleShownOf.replace("{shown}", String(employees.length)).replace("{total}", String(total))}
          </p>
          {employees.length < total && (
            <button
              type="button"
              data-testid="directory-load-more"
              disabled={loadingMore}
              onClick={loadMore}
              className="px-5 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition cursor-pointer"
            >
              {loadingMore ? t.loadingDataBtn : t.plansLoadMore}
            </button>
          )}
        </div>
      )}

      {roleOf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setRoleOf(null)} labelledBy="dlg-role-title" data-testid="role-dialog" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 id="dlg-role-title" className="font-bold text-slate-900 text-base">
              {roleOf.name} · {t.changeRoleBtn}
            </h3>
            <p className="text-xs text-slate-600">{t.changeRoleHint}</p>
            <select
              data-testid="role-select"
              aria-label={t.changeRoleBtn}
              value={roleChoice}
              onChange={(e) => setRoleChoice(e.target.value as Role)}
              disabled={roleOf.id === user?.id}
              className="w-full rounded-xl border border-slate-200 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleName(r)}
                </option>
              ))}
            </select>
            {roleError && (
              <p role="alert" data-testid="role-error" className="text-xs font-semibold text-rose-600">
                {roleError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRoleOf(null)} className="px-4 py-1.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer">
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="role-save"
                onClick={saveRole}
                disabled={roleBusy || roleOf.id === user?.id}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
              >
                {t.changeRoleSave}
              </button>
            </div>
          </DialogPanel>
        </div>
      )}

      {sessionsOf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setSessionsOf(null)} labelledBy="dlg-sessions-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl p-6 space-y-4">
            <h3 id="dlg-sessions-title" className="font-bold text-slate-900 text-base">
              {sessionsOf.name} · {t.sessionsBtn}
            </h3>
            <SessionsPanel employeeId={sessionsOf.id} onClose={() => setSessionsOf(null)} />
          </DialogPanel>
        </div>
      )}

      {resetResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setResetResult(null)} labelledBy="dlg-reset-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 id="dlg-reset-title" className="font-bold text-slate-900 text-base">{resetResult.name}</h3>
            <p className="text-xs text-slate-600">{t.resetPasswordDone}</p>
            <code data-testid="temporary-password" className="block p-3 rounded-xl bg-slate-100 text-sm font-mono break-all select-all">
              {resetResult.password}
            </code>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
              >
                OK
              </button>
            </div>
          </DialogPanel>
        </div>
      )}

      {/* Add Employee Modal */}
      {isAddingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel onClose={() => setIsAddingEmp(false)} labelledBy="dlg-add-employee-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 id="dlg-add-employee-title" className="font-bold text-slate-900 text-base">Add New Team Member</h3>
              <button
                type="button"
                onClick={() => setIsAddingEmp(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateEmployee} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Camille Dupont"
                  value={empForm.name}
                  onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Corporate Email *</label>
                <input
                  type="email"
                  required
                  placeholder="e.g., camille.dupont@company.internal"
                  value={empForm.email}
                  onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={empForm.departmentId}
                    onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Seniority Level</label>
                  <select
                    value={empForm.level}
                    onChange={(e) => setEmpForm({ ...empForm, level: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Junior">Junior</option>
                    <option value="Mid-Level">Mid-Level</option>
                    <option value="Senior">Senior</option>
                    <option value="Lead">Lead</option>
                    <option value="Manager">Manager</option>
                    <option value="Director">Director</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Job Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Senior Systems Engineer"
                    value={empForm.title}
                    onChange={(e) => setEmpForm({ ...empForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.directManagerLabel}</label>
                  <div data-testid="new-employee-manager">
                    <EmployeePicker
                      value={managerChoice}
                      onChange={(m) => {
                        setManagerChoice(m);
                        setEmpForm({ ...empForm, managerId: m ? String(m.id) : "" });
                      }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Bio / Growth Focus</label>
                <textarea
                  rows={2}
                  placeholder="Summary of responsibilities and career aspirations..."
                  value={empForm.bio}
                  onChange={(e) => setEmpForm({ ...empForm, bio: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddingEmp(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Creating..." : "Add Member"}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      )}

      {/* Complete CV Viewer Modal */}
      {selectedCvEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          {/* A document: it stays light in the dark theme too (a light island, so no dark: classes inside) */}
          <DialogPanel onClose={() => setSelectedCvEmployee(null)} labelledBy="dlg-cv-title" data-theme="light" className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl my-auto max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in-50 duration-200 text-xs">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-indigo-600/50">
                  <FileText className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 id="dlg-cv-title" className="font-bold text-base text-white">{selectedCvEmployee.name} — Curriculum Vitae</h3>
                  <p className="text-[11px] text-slate-400">
                    {selectedCvEmployee.title} &bull; {selectedCvEmployee.departmentName || "Engineering"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print CV</span>
                </button>
                <button aria-label={t.excelClose}
                  type="button"
                  onClick={() => setSelectedCvEmployee(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body / Formatted CV Content */}
            <div className="p-6 sm:p-8 overflow-y-auto space-y-6">
              {/* Header profile info */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="flex items-center gap-4">
                  {selectedCvEmployee.avatarUrl ? (
                    <img
                      src={selectedCvEmployee.avatarUrl}
                      alt={selectedCvEmployee.name}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xl shrink-0">
                      {selectedCvEmployee.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">{selectedCvEmployee.name}</h2>
                    <p className="text-sm font-semibold text-indigo-700">{selectedCvEmployee.title}</p>
                    <p className="text-xs text-slate-500">
                      Level: {selectedCvEmployee.level} &bull; Department: {selectedCvEmployee.departmentName || "General"}
                    </p>
                  </div>
                </div>

                {/* Contact Badges */}
                <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                  <div className="flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{selectedCvEmployee.email}</span>
                  </div>
                  {selectedCvEmployee.phone && (
                    <div className="flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{selectedCvEmployee.phone}</span>
                    </div>
                  )}
                  {selectedCvEmployee.location && (
                    <div className="flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{selectedCvEmployee.location}</span>
                    </div>
                  )}
                </div>
              </div>

              <AiSummaryButton kind="path" subjectId={selectedCvEmployee.id} />

              <PotentialAssessmentPanel key={selectedCvEmployee.id} employeeId={selectedCvEmployee.id} canEdit={canManage} />

              {canManage && <TalentRatingPanel key={`talent-${selectedCvEmployee.id}`} employeeId={selectedCvEmployee.id} />}

              {/* Bio / Summary */}
              {selectedCvEmployee.bio && (
                <div className="space-y-1">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500">
                    Professional Summary
                  </h4>
                  <p className="text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    {selectedCvEmployee.bio}
                  </p>
                </div>
              )}

              {/* Work Experience */}
              {(() => {
                let experiences: any[] = [];
                try {
                  experiences = typeof selectedCvEmployee.workExperience === "string"
                    ? JSON.parse(selectedCvEmployee.workExperience)
                    : selectedCvEmployee.workExperience || [];
                } catch {
                  experiences = [];
                }

                if (experiences.length === 0) return null;

                return (
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Work Experience
                    </h4>
                    <div className="space-y-3">
                      {experiences.map((exp: any, i: number) => (
                        <div key={i} className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200 space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-bold text-slate-900 text-sm">
                              {exp.title} &bull; <span className="text-indigo-700">{exp.company}</span>
                            </span>
                            <span className="text-slate-500 text-[11px] font-medium">{exp.period}</span>
                          </div>
                          {exp.description && <p className="text-slate-600">{exp.description}</p>}
                          {exp.achievements && exp.achievements.length > 0 && (
                            <ul className="list-disc list-inside space-y-0.5 text-slate-600 text-[11px] pt-1">
                              {exp.achievements.map((ach: string, j: number) => (
                                <li key={j}>{ach}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Education */}
              {(() => {
                let educationItems: any[] = [];
                try {
                  educationItems = typeof selectedCvEmployee.education === "string"
                    ? JSON.parse(selectedCvEmployee.education)
                    : selectedCvEmployee.education || [];
                } catch {
                  educationItems = [];
                }

                if (educationItems.length === 0) return null;

                return (
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Education & Academic Background
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {educationItems.map((edu: any, i: number) => (
                        <div key={i} className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                          <div className="font-bold text-slate-900">{edu.degree}</div>
                          <div className="text-slate-700">{edu.institution}</div>
                          <div className="text-[11px] text-slate-500 mt-1 flex justify-between">
                            <span>{edu.year}</span>
                            {edu.gradeHonors && <span className="text-indigo-700 font-semibold">{edu.gradeHonors}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Certifications */}
              {(() => {
                let certs: any[] = [];
                try {
                  certs = typeof selectedCvEmployee.certifications === "string"
                    ? JSON.parse(selectedCvEmployee.certifications)
                    : selectedCvEmployee.certifications || [];
                } catch {
                  certs = [];
                }

                if (certs.length === 0) return null;

                return (
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Certifications & Accreditations
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {certs.map((c: any, i: number) => (
                        <div key={i} className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{c.name}</span>
                          </div>
                          <div className="text-slate-600 text-[11px] mt-0.5">
                            {c.issuer} &bull; {c.issueDate}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Skills */}
              {(() => {
                let skillList: string[] = [];
                try {
                  skillList = typeof selectedCvEmployee.skills === "string"
                    ? JSON.parse(selectedCvEmployee.skills)
                    : selectedCvEmployee.skills || [];
                } catch {
                  skillList = [];
                }

                if (skillList.length === 0) return null;

                return (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Technical & Professional Skills
                    </h4>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {skillList.map((s: string, i: number) => (
                        <span key={i} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Spoken Languages */}
              {(() => {
                let langList: any[] = [];
                try {
                  langList = typeof selectedCvEmployee.spokenLanguages === "string"
                    ? JSON.parse(selectedCvEmployee.spokenLanguages)
                    : selectedCvEmployee.spokenLanguages || [];
                } catch {
                  langList = [];
                }

                if (langList.length === 0) return null;

                return (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Languages Spoken
                    </h4>
                    <div className="flex flex-wrap gap-3">
                      {langList.map((l: any, i: number) => (
                        <div key={i} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 min-w-[120px]">
                          <span className="font-bold text-slate-900 block">{l.language}</span>
                          <span className="text-indigo-600 text-[11px] font-semibold">{l.proficiency}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCvEmployee(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition"
              >
                Close
              </button>
            </div>
          </DialogPanel>
        </div>
      )}
    </div>
  );
}
