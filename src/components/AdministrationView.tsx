"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { courseCategoryLabel, competencyCategoryLabel, seniorityLabel } from "@/lib/value-labels";
import {
  LANGUAGE_CODES,
  LANGUAGE_INFO,
  parseEnabledLanguages,
  serializeEnabledLanguages,
  type LanguageCode,
} from "@/lib/languages";
import React, { useState, useEffect } from "react";
import { isCatalogEditorRole } from "@/lib/roles";
import { useApp } from "@/context/AppContext";
import { AuditLogView } from "@/components/AuditLogView";
import { SsoStatusPanel } from "@/components/SsoStatusPanel";
import { IntegrationsPanel } from "@/components/IntegrationsPanel";
import {
  EMPTY_VALIDITY,
  ValidityBadge,
  ValidityFields,
  ValidityFilter,
  matchesValidityFilter,
  validityOf,
  validityPayload,
  type ValidityFilterValue,
  type ValidityFormValue,
} from "@/components/CatalogValidity";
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
  Trash2,
  Edit2,
  Search,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  DollarSign,
  Briefcase,
  Sparkles,
  HelpCircle,
  TrendingUp,
  Save,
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
  // Active switch and validity dates of the entry being edited (shared by the four catalogs), and the list filter.
  const [validityForm, setValidityForm] = useState<ValidityFormValue>(EMPTY_VALIDITY);
  const [validityFilter, setValidityFilter] = useState<ValidityFilterValue>("all");
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Data states
  const [blueprints, setBlueprints] = useState<CareerBlueprint[]>([]);
  const [targets, setTargets] = useState<TargetRole[]>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [departments, setDepartments] = useState<Department[]>(initialDepts || []);
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // System settings state
  const [adminDefaultLang, setAdminDefaultLang] = useState<string>("en");
  const [adminEnabledLangs, setAdminEnabledLangs] = useState<string[]>([...LANGUAGE_CODES]);
  const [adminOrgName, setAdminOrgName] = useState<string>("TalentForge Enterprise");
  const [adminDefaultPeriod, setAdminDefaultPeriod] = useState<string>("Annual 2026");
  const [adminDueSoonDays, setAdminDueSoonDays] = useState<string>("14");
  const [adminCheckInDays, setAdminCheckInDays] = useState<string>("30");
  const [adminDigestHour, setAdminDigestHour] = useState<string>("8");
  const [adminTalentPools, setAdminTalentPools] = useState<boolean>(false);
  const [adminSuccession, setAdminSuccession] = useState<boolean>(false);
  const [adminAi, setAdminAi] = useState<boolean>(false);
  const [adminOneToOne, setAdminOneToOne] = useState<boolean>(false);
  const [adminRecognitions, setAdminRecognitions] = useState<boolean>(false);
  const [aiStatus, setAiStatus] = useState<{ configured?: boolean; provider?: string | null; model?: string | null } | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);

  // Modals & form states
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

  const [isCompModalOpen, setIsCompModalOpen] = useState<boolean>(false);
  const [editingComp, setEditingComp] = useState<Competency | null>(null);
  const [compForm, setCompForm] = useState({
    name: "",
    category: "Technical",
    description: "",
    benchmarks: "",
  });

  const [isDeptModalOpen, setIsDeptModalOpen] = useState<boolean>(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState({
    name: "",
    code: "",
    budget: 25000,
    description: "",
    icon: "Briefcase",
  });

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

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Load all tables
  const loadAdminData = async () => {
    setLoading(true);
    await loadAdminDataCore();
  };

  const loadAdminDataCore = async () => {
    try {
      const [bpRes, trRes, compRes, deptRes, crsRes, stRes] = await Promise.all([
        fetch("/api/admin/blueprints"),
        fetch("/api/admin/targets"),
        fetch("/api/competencies"),
        fetch("/api/departments"),
        fetch("/api/courses"),
        fetch("/api/admin/settings"),
      ]);

      if (bpRes.ok) setBlueprints(await bpRes.json());
      if (trRes.ok) setTargets(await trRes.json());
      if (compRes.ok) setCompetencies(await compRes.json());
      if (deptRes.ok) setDepartments(await deptRes.json());
      if (crsRes.ok) setCourses(await crsRes.json());
      if (stRes.ok) {
        const stData = await stRes.json();
        if (stData.settingsMap) {
          if (stData.settingsMap.default_language) setAdminDefaultLang(stData.settingsMap.default_language);
          setAdminEnabledLangs(parseEnabledLanguages(stData.settingsMap.enabled_languages));
          if (stData.settingsMap.organization_name) setAdminOrgName(stData.settingsMap.organization_name);
          if (stData.settingsMap.default_plan_period) setAdminDefaultPeriod(stData.settingsMap.default_plan_period);
          if (stData.settingsMap.notify_due_soon_days) setAdminDueSoonDays(stData.settingsMap.notify_due_soon_days);
          if (stData.settingsMap.notify_checkin_days) setAdminCheckInDays(stData.settingsMap.notify_checkin_days);
          if (stData.settingsMap.digest_hour) setAdminDigestHour(stData.settingsMap.digest_hour);
          setAdminTalentPools(stData.settingsMap.feature_talent_pools === "true");
          setAdminSuccession(stData.settingsMap.feature_succession === "true");
          setAdminAi(stData.settingsMap.ai_enabled === "true");
          setAdminOneToOne(stData.settingsMap.feature_one_to_one === "true");
          setAdminRecognitions(stData.settingsMap.feature_recognitions === "true");
        }
      }
    } catch (e) {
      console.error("Failed to load admin tables:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      // One request: the default language is checked against the selectable ones sent with it.
      const updates = [
        { key: "default_language", value: adminDefaultLang },
        { key: "enabled_languages", value: serializeEnabledLanguages(adminEnabledLangs as LanguageCode[]), description: "Languages people can choose (codes separated by commas)" },
        { key: "organization_name", value: adminOrgName.trim() },
        { key: "default_plan_period", value: adminDefaultPeriod },
        { key: "notify_due_soon_days", value: adminDueSoonDays },
        { key: "notify_checkin_days", value: adminCheckInDays },
        { key: "digest_hour", value: adminDigestHour },
        { key: "feature_talent_pools", value: String(adminTalentPools) },
        { key: "feature_succession", value: String(adminSuccession) },
        { key: "feature_one_to_one", value: String(adminOneToOne) },
        { key: "feature_recognitions", value: String(adminRecognitions) },
        { key: "ai_enabled", value: String(adminAi) },
      ];
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      await refreshSystemSettings();
      await refreshModules();
      notify(t.systemSettingsSaved, "success");
      onDataChanged();
    } catch (err: any) {
      notify(err?.message ? `${t.errSaveSettingsFailed}: ${err.message}` : t.errSaveSettingsFailed, "error");
    } finally {
      setIsSavingSettings(false);
    }
  };

  useEffect(() => {
    loadAdminDataCore();
    fetch("/api/ai/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => status && setAiStatus(status))
      .catch(() => {});
  }, []);

  const notify = (message: string, type: "success" | "error" = "success") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3500);
  };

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
        await loadAdminData();
        onDataChanged();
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
        await loadAdminData();
        onDataChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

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
        await loadAdminData();
        onDataChanged();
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
        await loadAdminData();
        onDataChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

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
        await loadAdminData();
        onDataChanged();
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
        await loadAdminData();
        onDataChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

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
        await loadAdminData();
        onDataChanged();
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
        await loadAdminData();
        onDataChanged();
      }
    } catch (err) {
      notify(t.errDeleteFailed, "error");
    }
  };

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
        await loadAdminData();
        onDataChanged();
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
        await loadAdminData();
        onDataChanged();
      }
    } catch (err) {
      notify(t.errDeleteCourseFailed, "error");
    }
  };

  // Filtering helpers
  const q = searchQuery.toLowerCase();

  const filteredBlueprints = blueprints.filter(
    (b) =>
      b.name.toLowerCase().includes(q) ||
      b.targetRole.toLowerCase().includes(q) ||
      b.departmentName.toLowerCase().includes(q)
  ).filter((b) => matchesValidityFilter(b, validityFilter));

  const filteredTargets = targets.filter(
    (tr) =>
      tr.title.toLowerCase().includes(q) ||
      tr.department.toLowerCase().includes(q) ||
      tr.level.toLowerCase().includes(q) ||
      (tr.coreCompetencies && tr.coreCompetencies.toLowerCase().includes(q))
  ).filter((tr) => matchesValidityFilter(tr, validityFilter));

  const filteredCompetencies = competencies.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q)
  ).filter((c) => matchesValidityFilter(c, validityFilter));

  const filteredDepartments = departments.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q) ||
      (d.description && d.description.toLowerCase().includes(q))
  );

  const filteredCourses = courses.filter(
    (crs) =>
      crs.title.toLowerCase().includes(q) ||
      crs.provider.toLowerCase().includes(q) ||
      crs.category.toLowerCase().includes(q)
  ).filter((crs) => matchesValidityFilter(crs, validityFilter));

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
              onClick={handleOpenAddBlueprint}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewBlueprint}</span>
            </button>
          )}

          {canManage && activeSubTab === "targets" && (
            <button
              type="button"
              onClick={handleOpenAddTarget}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewTarget}</span>
            </button>
          )}

          {canManage && activeSubTab === "competencies" && (
            <button
              type="button"
              onClick={handleOpenAddComp}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addNewCompetency}</span>
            </button>
          )}

          {canManage && activeSubTab === "departments" && (
            <button
              type="button"
              onClick={handleOpenAddDept}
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

      {/* --- TABLE 1: CAREER BLUEPRINTS --- */}
      {activeSubTab === "blueprints" && (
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
                      <td className="py-3.5 px-4 font-semibold text-slate-700">${bp.budgetAllocated}</td>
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
      )}

      {/* --- TABLE 2: TARGET ROLES & BENCHMARKS --- */}
      {activeSubTab === "targets" && (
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
                  <th className="py-3 px-4">{t.targetBudgetLabel}</th>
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
                      <td className="py-3.5 px-4 font-bold text-slate-800">${tr.targetAnnualBudget}</td>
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
      )}

      {/* --- TABLE 3: COMPETENCIES MASTER --- */}
      {activeSubTab === "competencies" && (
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
      )}

      {/* --- TABLE 4: DEPARTMENTS & BUDGETS --- */}
      {activeSubTab === "departments" && (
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
                      <td className="py-3.5 px-4 font-bold text-slate-900">${dept.budget?.toLocaleString()}</td>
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
      )}

      {/* --- TABLE 5: TRAINING COURSES --- */}
      {activeSubTab === "courses" && (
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
                      <td className="py-3.5 px-4 font-bold text-slate-800">${crs.cost}</td>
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
      )}

      {/* --- SECTION 6: SYSTEM SETTINGS & DEFAULT LANGUAGE --- */}
      {isAdministrator && activeSubTab === "sso" && <SsoStatusPanel />}
      {isAdministrator && activeSubTab === "integrations" && <IntegrationsPanel />}
      {isAdministrator && activeSubTab === "audit" && <AuditLogView />}

      {isAdministrator && activeSubTab === "settings" && (
        <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in duration-200">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">{t.systemDefaultLanguageTitle}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{t.systemDefaultLanguageDesc}</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveSystemSettings} className="space-y-6">
            {/* Language Selection Grid */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                {t.systemDefaultLanguageTitle} · {t.languagesEnabledTitle}
              </label>

              <div data-testid="admin-language-cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {LANGUAGE_CODES.map((code) => {
                  const item = LANGUAGE_INFO[code];
                  const isSelected = adminDefaultLang === code;
                  const isEnabled = adminEnabledLangs.includes(code);
                  return (
                    <div
                      key={code}
                      data-testid={`admin-language-${code}`}
                      onClick={() => {
                        // the default language is always selectable
                        setAdminDefaultLang(code);
                        setAdminEnabledLangs((list) => (list.includes(code) ? list : [...list, code]));
                      }}
                      className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/10 shadow-sm ring-2 ring-indigo-500/20"
                          : isEnabled
                            ? "border-slate-200 hover:border-indigo-300 dark:hover:border-indigo-400/30 bg-slate-50 hover:bg-white"
                            : "border-dashed border-slate-300 bg-slate-50/50 opacity-70 hover:opacity-100"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <span className="text-2xl">{item.flag}</span>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                            {t.languageDefaultBadge}
                          </span>
                        )}
                      </div>
                      <div className="mt-3">
                        <span className="font-bold text-slate-900 text-sm block">{item.label}</span>
                        <span className="text-[11px] text-slate-500 font-medium">{item.english}</span>
                      </div>
                      <label
                        className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-slate-700"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          data-testid={`admin-language-enabled-${code}`}
                          checked={isEnabled}
                          disabled={isSelected}
                          onChange={(e) =>
                            setAdminEnabledLangs((list) => (e.target.checked ? [...list, code] : list.filter((c) => c !== code)))
                          }
                          className="size-4 rounded border-slate-300 accent-indigo-600"
                        />
                        {t.languageSelectable}
                      </label>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 mt-2">{t.languagesEnabledHint}</p>
              {adminEnabledLangs.length === 1 && (
                <p data-testid="admin-language-one-hint" className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                  {t.languagesOnlyOneHint}
                </p>
              )}
              <p className="text-[11px] text-slate-500 mt-2">
                {t.settingsUserLanguageNote}
              </p>
            </div>

            {/* General Organization Settings */}
            <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {t.settingsOrgNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={adminOrgName}
                  onChange={(e) => setAdminOrgName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {t.settingsPeriodLabel}
                </label>
                <input
                  type="text"
                  required
                  value={adminDefaultPeriod}
                  onChange={(e) => setAdminDefaultPeriod(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                />
              </div>
            </div>

            {/* Notifications */}
            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{t.notifSettingsTitle}</h4>
                <p className="text-slate-500 mt-0.5">{t.notifSettingsHint}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-due-soon-days">
                    {t.notifDueSoonDays}
                  </label>
                  <input
                    id="admin-due-soon-days"
                    data-testid="admin-due-soon-days"
                    type="number"
                    min={1}
                    max={60}
                    step={1}
                    required
                    value={adminDueSoonDays}
                    onChange={(e) => setAdminDueSoonDays(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-checkin-days">
                    {t.notifCheckInDays}
                  </label>
                  <input
                    id="admin-checkin-days"
                    data-testid="admin-checkin-days"
                    type="number"
                    min={7}
                    max={90}
                    step={1}
                    required
                    value={adminCheckInDays}
                    onChange={(e) => setAdminCheckInDays(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-digest-hour">
                    {t.notifDigestHour}
                  </label>
                  <input
                    id="admin-digest-hour"
                    data-testid="admin-digest-hour"
                    type="number"
                    min={0}
                    max={23}
                    step={1}
                    required
                    value={adminDigestHour}
                    onChange={(e) => setAdminDigestHour(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                  <p className="text-slate-500 mt-1">{t.notifDigestHourHint}</p>
                </div>
              </div>
            </div>

            {/* Talent management: optional parts */}
            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{t.talentFeaturesTitle}</h4>
                <p className="text-slate-500 mt-0.5">{t.talentFeaturesDesc}</p>
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-feature-pools"
                  checked={adminTalentPools}
                  onChange={(e) => setAdminTalentPools(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="block font-semibold text-slate-700">{t.talentFeaturePools}</span>
                  <span className="text-slate-500">{t.talentFeaturePoolsDesc}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-feature-succession"
                  checked={adminSuccession}
                  onChange={(e) => setAdminSuccession(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="block font-semibold text-slate-700">{t.talentFeatureSucc}</span>
                  <span className="text-slate-500">{t.talentFeatureSuccDesc}</span>
                </span>
              </label>
            </div>

            {/* Optional sections: 1:1 meetings and recognitions */}
            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs" data-testid="admin-modules-section">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{t.modulesTitle}</h4>
                <p className="text-slate-500 mt-0.5">{t.modulesDesc}</p>
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-module-one-to-one"
                  checked={adminOneToOne}
                  onChange={(e) => setAdminOneToOne(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="block font-semibold text-slate-700">{t.oneToOneTitle}</span>
                  <span className="text-slate-500">{t.moduleOneToOneDesc}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-module-recognitions"
                  checked={adminRecognitions}
                  onChange={(e) => setAdminRecognitions(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="block font-semibold text-slate-700">{t.recognitionsTitle}</span>
                  <span className="text-slate-500">{t.moduleRecognitionsDesc}</span>
                </span>
              </label>
            </div>

            {/* AI summaries: off until an administrator switches them on */}
            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs" data-testid="admin-ai-section">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{t.aiAdminTitle}</h4>
                <p className="text-slate-500 mt-0.5">{t.aiAdminDesc}</p>
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-ai-enabled"
                  checked={adminAi}
                  onChange={(e) => setAdminAi(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="block font-semibold text-slate-700">{t.aiAdminEnable}</span>
                  <span className="text-slate-500">{t.aiAdminEnableDesc}</span>
                </span>
              </label>
              <p className="text-slate-600" data-testid="admin-ai-status">
                <span className="font-semibold">{t.aiAdminProvider}:</span>{" "}
                {aiStatus?.configured ? `${aiStatus.provider}${aiStatus.model ? ` (${aiStatus.model})` : ""}` : t.aiAdminNotConfigured}
              </p>
              {!aiStatus?.configured && <p className="text-slate-500">{t.aiAdminConfigHint}</p>}
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500" data-testid="admin-settings-effect-note">
                {t.settingsEffectNote}
              </span>
              <button
                type="submit"
                data-testid="admin-settings-save"
                disabled={isSavingSettings}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingSettings ? t.settingsSaving : t.saveSystemSettings}</span>
              </button>
            </div>
          </form>
        </div>
      )}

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
                  <label className="block font-semibold text-slate-700 mb-1">{t.admLearningBudget}</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">{t.targetBudgetLabel}</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">{t.admAnnualBudget}</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">{t.admCostUsd}</label>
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
    </div>
  );
}
