"use client";

import { useState, useEffect, useRef } from "react";
import type { AdminCatalogHandle } from "@/components/admin/types";
import { AdminBlueprints } from "@/components/admin/AdminBlueprints";
import { AdminTargets } from "@/components/admin/AdminTargets";
import { AdminCompetencies } from "@/components/admin/AdminCompetencies";
import { AdminDepartments } from "@/components/admin/AdminDepartments";
import { AdminCourses } from "@/components/admin/AdminCourses";
import { AdminSettingsSection } from "@/components/admin/AdminSettingsSection";
import { isCatalogEditorRole } from "@/lib/roles";
import { useApp } from "@/context/AppContext";
import { AuditLogView } from "@/components/AuditLogView";
import { SsoStatusPanel } from "@/components/SsoStatusPanel";
import { IntegrationsPanel } from "@/components/IntegrationsPanel";
import { ValidityFilter, type ValidityFilterValue } from "@/components/CatalogValidity";
import {
  CareerBlueprint,
  TargetRole,
  Competency,
  Department,
  TrainingCourse,
} from "@/types";
import {
  Settings,
  Layers,
  Award,
  BookOpen,
  Building,
  Plus,
  Search,
  CheckCircle2,
  X,
  Sparkles,
  RefreshCw,
  Globe,
  ScrollText,
  KeyRound,
  Plug,
} from "lucide-react";

/**
 * `departments` are the ones loaded by the page; `onDataChanged` runs when the catalogs or departments change so the rest of the app reloads.
 */
interface AdministrationViewProps {
  departments: Department[];
  onDataChanged: () => void;
}

/**
 * The Administration section. Catalog editors (administrators and HR Development) manage blueprints, target roles, competencies,
 * courses and departments; only administrators also see sign-in and synchronization, the audit log and the settings
 * (language, optional modules, talent, notifications, AI).
 */
export function AdministrationView({ departments: initialDepts, onDataChanged }: AdministrationViewProps) {
  const { t, role, refreshSystemSettings, refreshModules } = useApp();
  const canManage = isCatalogEditorRole(role);
  const isAdministrator = role === "administrator";

  const [activeSubTab, setActiveSubTab] = useState<"blueprints" | "targets" | "competencies" | "departments" | "courses" | "settings" | "sso" | "integrations" | "audit">("blueprints");
  const [searchQuery, setSearchQuery] = useState<string>("");
  // Validity filter of the list (the switch and the dates of an entry belong to each section's form).
  const [validityFilter, setValidityFilter] = useState<ValidityFilterValue>("all");
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Data of the catalogs; each section below edits its own table and asks for a reload when something changes
  const [blueprints, setBlueprints] = useState<CareerBlueprint[]>([]);
  const [targets, setTargets] = useState<TargetRole[]>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [departments, setDepartments] = useState<Department[]>(initialDepts || []);
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const blueprintsRef = useRef<AdminCatalogHandle>(null);
  const targetsRef = useRef<AdminCatalogHandle>(null);
  const competenciesRef = useRef<AdminCatalogHandle>(null);
  const departmentsRef = useRef<AdminCatalogHandle>(null);

  const loadAdminDataCore = async () => {
    try {
      const [bpRes, trRes, compRes, deptRes, crsRes] = await Promise.all([
        fetch("/api/admin/blueprints"),
        fetch("/api/admin/targets"),
        fetch("/api/competencies"),
        fetch("/api/departments"),
        fetch("/api/courses"),
      ]);

      if (bpRes.ok) setBlueprints(await bpRes.json());
      if (trRes.ok) setTargets(await trRes.json());
      if (compRes.ok) setCompetencies(await compRes.json());
      if (deptRes.ok) setDepartments(await deptRes.json());
      if (crsRes.ok) setCourses(await crsRes.json());
    } catch (e) {
      console.error("Failed to load admin tables:", e);
    } finally {
      setLoading(false);
    }
  };

  // Load all tables
  const loadAdminData = async () => {
    setLoading(true);
    await loadAdminDataCore();
  };

  /** A section saved or deleted something: reload the tables and let the rest of the app reload too. */
  const handleChanged = async () => {
    await loadAdminData();
    onDataChanged();
  };

  useEffect(() => {
    void (async () => {
      await loadAdminDataCore();
    })();
  }, []);

  const notify = (message: string, type: "success" | "error" = "success") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3500);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between shadow-lg ${
            notification.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-400/30"
              : "bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-400/30"
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{notification.message}</span>
          </div>
          <button type="button" onClick={() => setNotification(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
              <Settings className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight">{t.adminTitle}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">{t.adminSubtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          {canManage && activeSubTab === "blueprints" && (
            <button
              type="button"
              onClick={() => blueprintsRef.current?.openAdd()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewBlueprint}</span>
            </button>
          )}

          {canManage && activeSubTab === "targets" && (
            <button
              type="button"
              onClick={() => targetsRef.current?.openAdd()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewTarget}</span>
            </button>
          )}

          {canManage && activeSubTab === "competencies" && (
            <button
              type="button"
              onClick={() => competenciesRef.current?.openAdd()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewCompetency}</span>
            </button>
          )}

          {canManage && activeSubTab === "departments" && (
            <button
              type="button"
              onClick={() => departmentsRef.current?.openAdd()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewDepartment}</span>
            </button>
          )}

          <button
            type="button"
            onClick={loadAdminData}
            className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition"
            title={t.admRefreshRecords}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs (they wrap instead of scrolling) and, below them, the search */}
      <div className="flex flex-col items-start gap-3">
        <div
          data-testid="admin-subtabs"
          className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-semibold w-full sm:w-fit max-w-full"
        >
          <button
            type="button"
            onClick={() => {
              setActiveSubTab("blueprints");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "blueprints" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t.blueprintsSubTab} ({blueprints.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab("targets");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "targets" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>{t.targetsSubTab} ({targets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab("competencies");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "competencies" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.competenciesSubTab} ({competencies.length})</span>
          </button>

          <button
            type="button"
            data-testid="admin-subtab-departments"
            onClick={() => {
              setActiveSubTab("departments");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "departments" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>{t.departmentsSubTab} ({departments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab("courses");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "courses" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{t.coursesSubTab} ({courses.length})</span>
          </button>

          {/* Settings, sign-in status and activity log stay with the administrator; HR Development has the catalogs */}
          {isAdministrator && (
            <>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab("settings");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            data-testid="admin-subtab-settings"
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "settings" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{t.settingsSubTab}</span>
          </button>

          <button
            type="button"
            data-testid="admin-subtab-sso"
            onClick={() => {
              setActiveSubTab("sso");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "sso" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{t.ssoSubTab}</span>
          </button>

          <button
            type="button"
            data-testid="admin-subtab-integrations"
            onClick={() => {
              setActiveSubTab("integrations");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "integrations" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            <span>{t.integrationsSubTab}</span>
          </button>

          <button
            type="button"
            data-testid="admin-subtab-audit"
            onClick={() => {
              setActiveSubTab("audit");
              setSearchQuery("");
              setValidityFilter("all");
            }}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 ${
              activeSubTab === "audit" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-bold" : "text-slate-600"
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>{t.auditSubTab}</span>
          </button>
            </>
          )}
        </div>

        {["blueprints", "targets", "competencies", "courses"].includes(activeSubTab) && (
          <ValidityFilter value={validityFilter} onChange={setValidityFilter} />
        )}

        <div className="relative w-full sm:w-72 text-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            data-testid="admin-search"
            placeholder={t.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
          />
        </div>
      </div>


      {activeSubTab === "blueprints" && <AdminBlueprints ref={blueprintsRef} blueprints={blueprints} departments={departments} notify={notify} onChanged={handleChanged} query={searchQuery} validityFilter={validityFilter} canManage={canManage} loading={loading} />}
      {activeSubTab === "targets" && <AdminTargets ref={targetsRef} targets={targets} departments={departments} notify={notify} onChanged={handleChanged} query={searchQuery} validityFilter={validityFilter} canManage={canManage} loading={loading} />}
      {activeSubTab === "competencies" && <AdminCompetencies ref={competenciesRef} competencies={competencies} notify={notify} onChanged={handleChanged} query={searchQuery} validityFilter={validityFilter} canManage={canManage} loading={loading} />}
      {activeSubTab === "departments" && <AdminDepartments ref={departmentsRef} departments={departments} notify={notify} onChanged={handleChanged} query={searchQuery} validityFilter={validityFilter} canManage={canManage} loading={loading} />}
      {activeSubTab === "courses" && <AdminCourses courses={courses} notify={notify} onChanged={handleChanged} query={searchQuery} validityFilter={validityFilter} canManage={canManage} loading={loading} />}

      {isAdministrator && activeSubTab === "sso" && <SsoStatusPanel />}
      {isAdministrator && activeSubTab === "integrations" && <IntegrationsPanel />}
      {isAdministrator && activeSubTab === "audit" && <AuditLogView />}
      {isAdministrator && activeSubTab === "settings" && <AdminSettingsSection notify={notify} onDataChanged={onDataChanged} />}
    </div>
  );
}
