"use client";

import { DialogPanel } from "@/components/DialogPanel";
import PlanOkrPanel from "@/components/PlanOkrPanel";
import { isPrivilegedRole } from "@/lib/roles";
import AiSummaryButton from "@/components/AiSummaryButton";
import React, { useState } from "react";
import { DevelopmentPlan, PlanGoal, PlanReview, EmployeeCompetency } from "@/types";
import {
  X,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  UserCheck,
  Award,
  Layers,
  Target,
  Plus,
  Trash2,
  FileText,
  FileCheck,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Check,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  Briefcase,
  Lightbulb,
  Printer,
  Sparkles,
  BookOpen,
  Film,
  Video,
  Headphones,
} from "lucide-react";

/**
 * `planId` is the plan to show (null = closed); `onPlanUpdated` runs after any change so the lists behind reload.
 */
interface PlanDetailModalProps {
  planId: number | null;
  onClose: () => void;
  onPlanUpdated: () => void;
}

import { useApp } from "@/context/AppContext";
import { formatPlanDate, formatSignedDate } from "@/lib/dates";
import { allowedNextStatuses } from "@/lib/plan-status";
import { ratingLabel } from "@/components/rating-labels";

/** Loads a plan with its details from /api/plans/:id; throws when the request fails. */
async function requestPlan(planId: number) {
  const res = await fetch(`/api/plans/${planId}`);
  if (!res.ok) throw new Error("Failed to load plan details");
  return res.json();
}

/**
 * One plan in a dialog: data, goals (70-20-10), objectives and key results (PlanOkrPanel), check-ins, signatures and the
 * status changes the life cycle allows to the caller (see allowedNextStatuses). Every action calls the API, which checks the
 * permissions again.
 */
/** Value of the key-result select that stands for "create a new key result together with this action". */
const NEW_KEY_RESULT = "new";

export function PlanDetailModal({ planId, onClose, onPlanUpdated }: PlanDetailModalProps) {
  const { t, locale, role } = useApp();
  const statusLabels: Record<string, string> = {
    draft: t.statusDraft,
    in_progress: t.statusInProgress,
    under_review: t.statusUnderReview,
    completed: t.statusCompleted,
    needs_attention: t.statusNeedsAttention,
  };
  const [plan, setPlan] = useState<DevelopmentPlan | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  // why a change of the plan was refused (e.g. another plan of the person is already in progress)
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"goals" | "competencies" | "reviews" | "vision" | "okr">("goals");
  const [goalFilter, setGoalFilter] = useState<"all" | "experiential_70" | "social_20" | "formal_10" | "self_learning">("all");

  // New goal modal state
  const [isAddingGoal, setIsAddingGoal] = useState<boolean>(false);
  const [goalForm, setGoalForm] = useState({
    title: "",
    frameworkCategory: "experiential_70" as "experiential_70" | "social_20" | "formal_10" | "self_learning",
    resourceType: "" as "" | "book" | "film" | "video" | "podcast",
    resourceCreator: "",
    resourceUrl: "",
    description: "",
    targetDate: "",
    priority: "medium" as "low" | "medium" | "high",
    successCriteria: "",
    estimatedHours: 15,
    cost: 0,
    keyResultId: "",
  });
  // Key result created together with the new action (goalForm.keyResultId === NEW_KEY_RESULT); objectiveId "" = new objective
  const emptyNewKr = { objectiveId: "", objectiveTitle: "", title: "", unit: "", startValue: "0", targetValue: "" };
  const [newKr, setNewKr] = useState(emptyNewKr);
  const [goalError, setGoalError] = useState<string>("");

  // OKR of the plan: version bumps when they change, the key results are the choices of the goal form and its chips
  const [okrVersion, setOkrVersion] = useState<number>(0);
  const [krOptions, setKrOptions] = useState<{ id: number; title: string; objective: string }[]>([]);
  const [objectiveOptions, setObjectiveOptions] = useState<{ id: number; title: string }[]>([]);
  React.useEffect(() => {
    if (!planId) return;
    let current = true;
    fetch(`/api/plans/${planId}/okrs`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (current && json) {
          setKrOptions(json.objectives.flatMap((o: any) => o.keyResults.map((k: any) => ({ id: k.id, title: k.title, objective: o.title }))));
          setObjectiveOptions(json.objectives.map((o: any) => ({ id: o.id, title: o.title })));
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [planId, okrVersion]);

  // New review modal state
  const [isAddingReview, setIsAddingReview] = useState<boolean>(false);
  const [reviewForm, setReviewForm] = useState({
    reviewerName: "",
    reviewerRole: "Manager",
    reviewDate: new Date().toISOString().split("T")[0],
    overallRating: "On Track",
    keyAchievements: "",
    feedback: "",
    employeeReflections: "",
    nextMilestones: "",
  });

  // Edit vision state
  const [isEditingVision, setIsEditingVision] = useState<boolean>(false);
  const [visionForm, setVisionForm] = useState({
    careerVision: "",
    strengths: "",
    areasForGrowth: "",
    targetRole: "",
    period: "",
    startDate: "",
    targetCompletionDate: "",
    budgetAllocated: 2000,
  });

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // What this user may do on this plan, decided by the server (src/lib/plan-permissions.ts).
  const perms = plan?.permissions;
  const canManagePlan = !!perms?.canEditPlan;
  const canUpdateProgress = !!perms?.canUpdateProgress;
  const canChangeStatus = !!perms?.canChangeStatus;
  const canSignAsManager = !!perms?.canSignAsManager;
  const canSignAsEmployee = !!perms?.canSignAsEmployee;
  const canAddReview = !!perms?.canAddReview;

  // Copy a freshly loaded plan into component state
  const applyPlan = React.useCallback((data: any) => {
    setPlan(data);
    setVisionForm({
      careerVision: data.careerVision || "",
      strengths: data.strengths || "",
      areasForGrowth: data.areasForGrowth || "",
      targetRole: data.targetRole || "",
      period: data.period || "",
      startDate: data.startDate || "",
      targetCompletionDate: data.targetCompletionDate || "",
      budgetAllocated: data.budgetAllocated || 2000,
    });
    // Pre-fill reviewer name if mentor is known
    if (data.mentorName) {
      setReviewForm((prev) => ({ ...prev, reviewerName: data.mentorName || "" }));
    }
  }, []);

  // Re-fetch with a visible loading state (used after edits)
  const fetchPlanDetail = React.useCallback(async () => {
    if (!planId) return;
    try {
      setLoading(true);
      setError(null);
      applyPlan(await requestPlan(planId));
    } catch (err: any) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [planId, applyPlan]);

  // Load the plan when the modal opens or points at another plan. State is only set from the
  // promise callbacks, and ignored if the plan changed or the modal closed in the meantime.
  React.useEffect(() => {
    if (!planId) return;
    let cancelled = false;
    requestPlan(planId)
      .then((data) => {
        if (!cancelled) applyPlan(data);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || "Something went wrong");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [planId, applyPlan]);

  if (!planId) return null;

  // Toggle goal status
  const handleToggleGoalStatus = async (goal: PlanGoal) => {
    const nextStatus =
      goal.status === "completed"
        ? "in_progress"
        : goal.status === "in_progress"
        ? "completed"
        : "in_progress";

    try {
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await fetchPlanDetail();
        onPlanUpdated();
      }
    } catch (err) {
      console.error("Failed to update goal:", err);
    }
  };

  // Delete goal
  const handleDeleteGoal = async (goalId: number) => {
    if (!confirm("Are you sure you want to remove this development objective?")) return;
    try {
      const res = await fetch(`/api/goals/${goalId}`, { method: "DELETE" });
      if (res.ok) {
        await fetchPlanDetail();
        onPlanUpdated();
      }
    } catch (err) {
      console.error("Failed to delete goal:", err);
    }
  };

  // Submit new goal
  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalForm.title.trim()) return;
    const creatingKr = goalForm.keyResultId === NEW_KEY_RESULT;
    try {
      setIsSubmitting(true);
      setGoalError("");
      const { keyResultId: _link, ...rest } = goalForm;
      const res = await fetch(`/api/plans/${planId}/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rest,
          ...(creatingKr
            ? {
                newKeyResult: {
                  ...(newKr.objectiveId ? { objectiveId: Number(newKr.objectiveId) } : { objectiveTitle: newKr.objectiveTitle }),
                  title: newKr.title,
                  unit: newKr.unit,
                  startValue: newKr.startValue === "" ? undefined : Number(newKr.startValue),
                  targetValue: newKr.targetValue === "" ? undefined : Number(newKr.targetValue),
                },
              }
            : { keyResultId: goalForm.keyResultId ? Number(goalForm.keyResultId) : undefined }),
        }),
      });
      if (!res.ok && creatingKr) {
        setGoalError(t.okrSaveError);
        return;
      }
      if (res.ok) {
        if (creatingKr) {
          setNewKr(emptyNewKr);
          setOkrVersion((v) => v + 1);
        }
        setIsAddingGoal(false);
        setGoalForm({
          title: "",
          frameworkCategory: "experiential_70",
          resourceType: "",
          resourceCreator: "",
          resourceUrl: "",
          description: "",
          targetDate: "",
          priority: "medium",
          successCriteria: "",
          estimatedHours: 15,
          cost: 0,
          keyResultId: "",
        });
        await fetchPlanDetail();
        onPlanUpdated();
      }
    } catch (err) {
      console.error("Failed to add goal:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit new review
  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewForm.reviewerName.trim() || !reviewForm.feedback.trim()) return;
    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/plans/${planId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reviewForm),
      });
      if (res.ok) {
        setIsAddingReview(false);
        setReviewForm({
          reviewerName: plan?.mentorName || "",
          reviewerRole: "Manager",
          reviewDate: new Date().toISOString().split("T")[0],
          overallRating: "On Track",
          keyAchievements: "",
          feedback: "",
          employeeReflections: "",
          nextMilestones: "",
        });
        await fetchPlanDetail();
        onPlanUpdated();
      }
    } catch (err) {
      console.error("Failed to add review:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Update plan metadata / status
  const handleUpdatePlanField = async (fields: Partial<DevelopmentPlan>) => {
    try {
      setUpdateError(null);
      const res = await fetch(`/api/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (res.ok) {
        await fetchPlanDetail();
        onPlanUpdated();
      } else {
        const data = await res.json().catch(() => ({}));
        setUpdateError(
          data.code === "plan_in_progress_exists" && data.otherPlanTitle
            ? t.planAnotherInProgress.replace("{title}", data.otherPlanTitle)
            : (data.error ?? t.planUpdateFailed)
        );
        await fetchPlanDetail(); // the selector goes back to the real status
      }
    } catch (err) {
      console.error("Failed to update plan field:", err);
    }
  };

  // A signature is final, so it is asked for once and never toggled back.
  const signPlan = async (field: "managerSignoff" | "employeeSignoff") => {
    if (!window.confirm(t.confirmSignature)) return;
    await handleUpdatePlanField({ [field]: true });
  };
  const signedLabel = (at?: number | null) => (at ? `${t.signedOn} ${formatSignedDate(at, locale)}` : t.signed);

  // Save vision form
  const handleSaveVision = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      await handleUpdatePlanField(visionForm);
      setIsEditingVision(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Print view
  const handlePrint = () => {
    window.print();
  };

  const goals = plan?.goals || [];
  const filteredGoals = goals.filter((g) => {
    if (goalFilter === "all") return true;
    return g.frameworkCategory === goalFilter;
  });

  const experientialGoals = goals.filter((g) => g.frameworkCategory === "experiential_70");
  const socialGoals = goals.filter((g) => g.frameworkCategory === "social_20");
  const formalGoals = goals.filter((g) => g.frameworkCategory === "formal_10");
  const selfLearningGoals = goals.filter((g) => g.frameworkCategory === "self_learning");
  const resourceLabel = (type?: string | null) =>
    type === "book" ? t.resourceBook : type === "film" ? t.resourceFilm : type === "video" ? t.resourceVideo : type === "podcast" ? t.resourcePodcast : "";
  const ResourceIcon = ({ type, className }: { type?: string | null; className?: string }) =>
    type === "film" ? <Film className={className} /> : type === "video" ? <Video className={className} /> : type === "podcast" ? <Headphones className={className} /> : <BookOpen className={className} />;

  const pct = plan?.completionPercentage || 0;
  const budgetSpent = plan?.budgetSpent ?? plan?.calculatedBudgetSpent ?? 0;
  const budgetAllocated = plan?.budgetAllocated || 2000;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
      <DialogPanel onClose={onClose} labelledBy="dlg-plan-detail-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl my-auto max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in-50 duration-200">
        {/* Top Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-gray-900 via-indigo-950 to-gray-900 text-white flex items-start justify-between shrink-0">
          <div className="flex items-start gap-4">
            {plan?.employeeAvatar ? (
              <img
                src={plan.employeeAvatar}
                alt={plan.employeeName || "Employee"}
                className="w-14 h-14 rounded-full object-cover border-2 border-indigo-400/50 shadow-md"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-indigo-500/30 text-white font-bold flex items-center justify-center text-xl border border-indigo-400/30">
                {plan?.employeeName?.charAt(0) || "U"}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                  {plan?.departmentName || "Department"}
                </span>
                <span className="text-xs text-slate-400">Period: {plan?.period}</span>
                {plan?.targetCompletionDate && (
                  <span data-testid="plan-end-shown" className="text-xs text-slate-400">
                    {t.planEndsOn}: {formatPlanDate(plan.targetCompletionDate, locale)}
                  </span>
                )}
              </div>
              <h2 id="dlg-plan-detail-title" data-testid="plan-detail-title" className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
                {plan?.title || "Development Plan"}
              </h2>
              <div className="flex items-center gap-2 text-sm text-indigo-200 mt-1">
                <span>{plan?.employeeName}</span>
                <span>&bull;</span>
                <span className="text-gray-300">{plan?.employeeTitle}</span>
                <span>&bull;</span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                  <Award className="w-4 h-4" /> Target: {plan?.targetRole}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="p-2 rounded-xl text-gray-300 hover:text-white hover:bg-white/10 dark:hover:bg-white/10 transition text-xs flex items-center gap-1"
              title="Print / Save as PDF"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button aria-label={t.excelClose}
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 dark:hover:bg-white/10 transition"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Loading / Error States */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-500 space-y-3">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium">Loading development plan roadmap...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-8 h-8 mx-auto mb-2" />
            <p className="font-semibold">{error}</p>
          </div>
        ) : plan ? (
          <>
            {/* KPI Banner / Controls */}
            <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs shrink-0">
              {/* Progress & Goals */}
              <div className="flex items-center gap-4">
                <div>
                  <div className="text-slate-500 font-medium">{t.overallProgress}</div>
                  <div className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    {pct}%
                    <span className="text-xs font-normal text-slate-500">
                      ({goals.filter((g) => g.status === "completed").length}/{goals.length} milestones)
                    </span>
                  </div>
                </div>
                <div className="w-32 hidden sm:block">
                  <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Training Budget */}
              <div className="flex items-center gap-3 border-l border-slate-200 pl-4">
                <div>
                  <div className="text-slate-500 font-medium">{t.trainingBudget}</div>
                  <div className="text-base font-bold text-slate-900">
                    ${budgetSpent}{" "}
                    <span className="text-xs font-normal text-slate-500">/ ${budgetAllocated}</span>
                  </div>
                </div>
              </div>

              {/* Status Switcher */}
              <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                <span className="text-slate-500 font-medium">{t.statusFilter}</span>
                <select
                  data-testid="plan-status-select"
                  value={plan.status}
                  onChange={(e) => handleUpdatePlanField({ status: e.target.value as any })}
                  disabled={!canChangeStatus || allowedNextStatuses(plan.status, isPrivilegedRole(role)).length === 0}
                  className="bg-white dark:bg-gray-800 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {/* the current status, then the ones the plan can go to (src/lib/plan-status.ts) */}
                  {[plan.status, ...allowedNextStatuses(plan.status, isPrivilegedRole(role))].map((st) => (
                    <option key={st} value={st}>
                      {statusLabels[st] ?? st}
                    </option>
                  ))}
                </select>
              </div>

              {/* Manager & Employee Signoffs */}
              <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                <button
                  type="button"
                  data-testid="manager-sign"
                  onClick={() => signPlan("managerSignoff")}
                  disabled={!canSignAsManager || plan.managerSignoff}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${canSignAsManager ? "cursor-pointer" : ""} ${
                    plan.managerSignoff
                      ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-400/30"
                      : "bg-white dark:bg-gray-800 text-slate-600 border-slate-300 hover:bg-slate-100"
                  }`}
                  title={plan.managerSignoff ? t.signaturesFinal : canSignAsManager ? "Click to sign as manager" : "Only the employee's manager, HR or an administrator can sign as manager"}
                >
                  <FileCheck className="w-3.5 h-3.5" />
                  <span data-testid="manager-signature">{t.managerSignoff}: {plan.managerSignoff ? signedLabel(plan.managerSignedAt) : t.pending}</span>
                </button>

                <button
                  type="button"
                  data-testid="employee-sign"
                  onClick={() => signPlan("employeeSignoff")}
                  disabled={!canSignAsEmployee || plan.employeeSignoff}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${canSignAsEmployee ? "cursor-pointer" : ""} ${
                    plan.employeeSignoff
                      ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-400/30"
                      : "bg-white dark:bg-gray-800 text-slate-600 border-slate-300 hover:bg-slate-100"
                  }`}
                  title={plan.employeeSignoff ? t.signaturesFinal : canSignAsEmployee ? "Click to sign as employee" : "Only the employee, HR or an administrator can sign as employee"}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span data-testid="employee-signature">{t.employeeSignoff}: {plan.employeeSignoff ? signedLabel(plan.employeeSignedAt) : t.pending}</span>
                </button>
              </div>
            </div>
            {plan.status === "draft" && (
              <p data-testid="draft-hint" className="px-6 pb-2 text-xs text-slate-500">{t.draftStartsOnSignatures}</p>
            )}

            {/* Started plans are modified by the privileged roles (HR, HR Development, administrators) only while they are under review */}
            {updateError && (
              <div role="alert" data-testid="plan-update-error" className="mx-6 mt-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                {updateError}
              </div>
            )}
            {perms && (perms.underReview || perms.needsReviewToEdit || perms.closed) && (
              <div
                data-testid="plan-review-banner"
                className={`mx-6 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  perms.needsReviewToEdit
                    ? "border-slate-200 bg-slate-50 text-slate-600"
                    : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-300"
                }`}
              >
                <span>{perms.needsReviewToEdit ? (plan.status === "in_progress" ? t.planReviewRequired : t.planReviewReopenFirst) : perms.canEditPlan ? t.planReviewActive : perms.underReview ? t.planReviewLocked : t.planClosedReadOnly}</span>
                {perms.needsReviewToEdit && plan.status === "in_progress" && (
                  <button
                    type="button"
                    data-testid="plan-review-start"
                    onClick={() => handleUpdatePlanField({ status: "under_review" })}
                    className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    {t.planReviewStart}
                  </button>
                )}
                {perms.needsReviewToEdit && plan.status !== "in_progress" && perms.canChangeStatus && (
                  <button
                    type="button"
                    data-testid="plan-reopen"
                    onClick={() => handleUpdatePlanField({ status: "in_progress" })}
                    className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    {t.planReopen}
                  </button>
                )}
                {perms.underReview && perms.canChangeStatus && (
                  <button
                    type="button"
                    data-testid="plan-review-end"
                    onClick={() => handleUpdatePlanField({ status: "in_progress" })}
                    className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    {t.planReviewEnd}
                  </button>
                )}
              </div>
            )}

            {/* Tab Navigation */}
            <div data-testid="plan-tabs" className="flex border-b border-slate-200 px-6 bg-white dark:bg-gray-800 gap-6 shrink-0 text-sm font-medium">
              <button
                type="button"
                onClick={() => setActiveTab("goals")}
                className={`py-3 flex min-w-0 items-center gap-2 text-left border-b-2 transition ${
                  activeTab === "goals"
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span>{t.modalGoalsTab} ({goals.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("competencies")}
                className={`py-3 flex min-w-0 items-center gap-2 text-left border-b-2 transition ${
                  activeTab === "competencies"
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{t.modalSkillAlignmentTab} ({plan.competencies?.length || 0})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("reviews")}
                className={`py-3 flex min-w-0 items-center gap-2 text-left border-b-2 transition ${
                  activeTab === "reviews"
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>{t.modalReviewsTab} ({plan.reviews?.length || 0})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("vision")}
                data-testid="tab-vision"
                className={`py-3 flex min-w-0 items-center gap-2 text-left border-b-2 transition ${
                  activeTab === "vision"
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>{t.modalVisionTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("okr")}
                data-testid="tab-okr"
                className={`py-3 flex min-w-0 items-center gap-2 text-left border-b-2 transition ${
                  activeTab === "okr"
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Target className="w-4 h-4 shrink-0" />
                <span>
                  {t.okrTab}
                  {krOptions.length > 0 ? ` (${krOptions.length})` : ""}
                </span>
              </button>
            </div>

            {/* Modal Body / Tab Contents */}
            <div className="p-6 overflow-y-auto grow space-y-6">
              <AiSummaryButton kind="plan" subjectId={planId} />
              {activeTab === "okr" && <PlanOkrPanel planId={planId} version={okrVersion} onChanged={() => setOkrVersion((v) => v + 1)} />}

              {/* TAB 1: 70-20-10 Goals */}
              {activeTab === "goals" && (
                <div className="space-y-6">
                  {/* Framework Overview Summary Card */}
                  <div className="bg-gradient-to-r from-indigo-50/70 dark:from-indigo-500/10 via-purple-50/40 dark:via-purple-500/10 to-slate-50 p-4 rounded-xl border border-indigo-100 dark:border-indigo-400/30 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-1.5">
                        <Lightbulb className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        70-20-10 Strategic Learning Model
                      </h3>
                      <p className="text-xs text-slate-600 max-w-xl">
                        Industry-standard capability building: 70% experiential on-the-job projects, 20% social coaching & mentorship, and 10% formal learning courses.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs font-semibold">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300">
                        70% Exp: {experientialGoals.length} goals
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300">
                        20% Social: {socialGoals.length} goals
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                        10% Formal: {formalGoals.length} goals
                      </span>
                      <span data-testid="goals-count-self" className="px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300">
                        {t.selfLearning}: {selfLearningGoals.length}
                      </span>
                    </div>
                  </div>

                  {/* Filter and Add Goal CTA */}
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setGoalFilter("all")}
                        className={`px-3 py-1 rounded-lg transition ${
                          goalFilter === "all" ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-semibold" : "text-slate-600"
                        }`}
                      >
                        All Milestones ({goals.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setGoalFilter("experiential_70")}
                        className={`px-3 py-1 rounded-lg transition ${
                          goalFilter === "experiential_70"
                            ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 shadow-xs font-semibold"
                            : "text-slate-600"
                        }`}
                      >
                        70% Experiential ({experientialGoals.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setGoalFilter("social_20")}
                        className={`px-3 py-1 rounded-lg transition ${
                          goalFilter === "social_20"
                            ? "bg-white dark:bg-gray-800 text-purple-700 dark:text-purple-300 shadow-xs font-semibold"
                            : "text-slate-600"
                        }`}
                      >
                        20% Social ({socialGoals.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setGoalFilter("formal_10")}
                        className={`px-3 py-1 rounded-lg transition ${
                          goalFilter === "formal_10"
                            ? "bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-300 shadow-xs font-semibold"
                            : "text-slate-600"
                        }`}
                      >
                        10% Formal ({formalGoals.length})
                      </button>
                      <button
                        type="button"
                        data-testid="goal-filter-self"
                        onClick={() => setGoalFilter("self_learning")}
                        className={`px-3 py-1 rounded-lg transition ${
                          goalFilter === "self_learning"
                            ? "bg-white dark:bg-gray-800 text-sky-700 dark:text-sky-300 shadow-xs font-semibold"
                            : "text-slate-600"
                        }`}
                      >
                        {t.selfLearning} ({selfLearningGoals.length})
                      </button>
                    </div>

                    {canManagePlan && (
                      <button
                        type="button"
                        onClick={() => {
                          setGoalError("");
                          setIsAddingGoal(true);
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" /> Add Action Item
                      </button>
                    )}
                  </div>

                  {/* Add Goal Form Inline Modal / Drawer */}
                  {isAddingGoal && (
                    <form
                      onSubmit={handleCreateGoal}
                      className="p-4 bg-slate-50 rounded-xl border border-indigo-200 dark:border-indigo-400/30 space-y-4 animate-in fade-in duration-150"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-slate-900 text-sm">Add New Development Action Item</h4>
                        <button aria-label={t.excelClose}
                          type="button"
                          onClick={() => setIsAddingGoal(false)}
                          className="text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">Objective / Action Title *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g., Lead cross-functional migration to event-driven services"
                            value={goalForm.title}
                            onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Framework Category</label>
                          <select
                            value={goalForm.frameworkCategory}
                            onChange={(e) =>
                              setGoalForm({
                                ...goalForm,
                                frameworkCategory: e.target.value as any,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          >
                            <option value="experiential_70">70% Experiential (On-the-job project / assignment)</option>
                            <option value="social_20">20% Social / Exposure (Mentorship / coaching / shadowing)</option>
                            <option value="formal_10">10% Formal Learning (Course / certification / workshop)</option>
                            <option value="self_learning">{t.selfLearningOption}</option>
                          </select>
                        </div>

                        {goalForm.frameworkCategory === "self_learning" && (
                          <div data-testid="self-learning-fields" className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg border border-sky-200 dark:border-sky-400/30 bg-sky-50/50 dark:bg-sky-500/5">
                            <div>
                              <label htmlFor="goal-resource-type" className="block font-medium text-slate-700 mb-1">{t.resourceTypeLabel}</label>
                              <select
                                id="goal-resource-type"
                                data-testid="goal-resource-type"
                                value={goalForm.resourceType}
                                onChange={(e) => setGoalForm({ ...goalForm, resourceType: e.target.value as "" | "book" | "film" | "video" | "podcast" })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              >
                                <option value="">{t.resourceNone}</option>
                                <option value="book">{t.resourceBook}</option>
                                <option value="film">{t.resourceFilm}</option>
                                <option value="video">{t.resourceVideo}</option>
                                <option value="podcast">{t.resourcePodcast}</option>
                              </select>
                            </div>
                            <div>
                              <label htmlFor="goal-resource-creator" className="block font-medium text-slate-700 mb-1">{t.resourceCreatorLabel}</label>
                              <input
                                id="goal-resource-creator"
                                data-testid="goal-resource-creator"
                                type="text"
                                maxLength={300}
                                value={goalForm.resourceCreator}
                                onChange={(e) => setGoalForm({ ...goalForm, resourceCreator: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              />
                            </div>
                            <div>
                              <label htmlFor="goal-resource-url" className="block font-medium text-slate-700 mb-1">{t.resourceUrlLabel}</label>
                              <input
                                id="goal-resource-url"
                                data-testid="goal-resource-url"
                                type="url"
                                maxLength={2000}
                                placeholder="https://"
                                value={goalForm.resourceUrl}
                                onChange={(e) => setGoalForm({ ...goalForm, resourceUrl: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              />
                            </div>
                          </div>
                        )}

                        <div className="sm:col-span-2">
                          <label htmlFor="goal-key-result" className="block font-medium text-slate-700 mb-1">{t.okrGoalLinkLabel}</label>
                          <select
                            id="goal-key-result"
                            data-testid="goal-key-result"
                            value={goalForm.keyResultId}
                            onChange={(e) => setGoalForm({ ...goalForm, keyResultId: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          >
                            <option value="">{t.okrGoalNoLink}</option>
                            {krOptions.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.objective} › {k.title}
                              </option>
                            ))}
                            <option value={NEW_KEY_RESULT}>{t.okrGoalCreateNew}</option>
                          </select>
                        </div>

                        {goalForm.keyResultId === NEW_KEY_RESULT && (
                          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-indigo-200 bg-indigo-50/40 dark:bg-gray-800/40 p-3" data-testid="goal-new-kr">
                            <div className="sm:col-span-2">
                              <label htmlFor="goal-new-kr-objective" className="block font-medium text-slate-700 mb-1">{t.okrObjectiveTitle}</label>
                              <select
                                id="goal-new-kr-objective"
                                data-testid="goal-new-kr-objective"
                                value={newKr.objectiveId}
                                onChange={(e) => setNewKr({ ...newKr, objectiveId: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              >
                                <option value="">{t.okrGoalNewObjective}</option>
                                {objectiveOptions.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {!newKr.objectiveId && (
                              <div className="sm:col-span-2">
                                <label htmlFor="goal-new-kr-objective-title" className="block font-medium text-slate-700 mb-1">{t.okrGoalNewObjective}</label>
                                <input
                                  id="goal-new-kr-objective-title"
                                  data-testid="goal-new-kr-objective-title"
                                  type="text"
                                  required
                                  maxLength={200}
                                  value={newKr.objectiveTitle}
                                  onChange={(e) => setNewKr({ ...newKr, objectiveTitle: e.target.value })}
                                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                                />
                              </div>
                            )}
                            <div className="sm:col-span-2">
                              <label htmlFor="goal-new-kr-title" className="block font-medium text-slate-700 mb-1">{t.okrKeyResultTitle}</label>
                              <input
                                id="goal-new-kr-title"
                                data-testid="goal-new-kr-title"
                                type="text"
                                required
                                maxLength={200}
                                value={newKr.title}
                                onChange={(e) => setNewKr({ ...newKr, title: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              />
                            </div>
                            <div>
                              <label htmlFor="goal-new-kr-unit" className="block font-medium text-slate-700 mb-1">{t.okrUnit}</label>
                              <input
                                id="goal-new-kr-unit"
                                data-testid="goal-new-kr-unit"
                                type="text"
                                maxLength={32}
                                value={newKr.unit}
                                onChange={(e) => setNewKr({ ...newKr, unit: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label htmlFor="goal-new-kr-start" className="block font-medium text-slate-700 mb-1">{t.okrStart}</label>
                                <input
                                  id="goal-new-kr-start"
                                  data-testid="goal-new-kr-start"
                                  type="number"
                                  step="any"
                                  required
                                  value={newKr.startValue}
                                  onChange={(e) => setNewKr({ ...newKr, startValue: e.target.value })}
                                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                                />
                              </div>
                              <div>
                                <label htmlFor="goal-new-kr-target" className="block font-medium text-slate-700 mb-1">{t.okrTarget}</label>
                                <input
                                  id="goal-new-kr-target"
                                  data-testid="goal-new-kr-target"
                                  type="number"
                                  step="any"
                                  required
                                  value={newKr.targetValue}
                                  onChange={(e) => setNewKr({ ...newKr, targetValue: e.target.value })}
                                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                                />
                              </div>
                            </div>
                            {goalError && (
                              <p role="alert" data-testid="goal-new-kr-error" className="sm:col-span-2 text-red-600">{goalError}</p>
                            )}
                          </div>
                        )}

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Target Completion Date</label>
                          <input
                            type="date"
                            value={goalForm.targetDate}
                            onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Estimated Hours</label>
                          <input
                            type="number"
                            min="1"
                            value={goalForm.estimatedHours}
                            onChange={(e) => setGoalForm({ ...goalForm, estimatedHours: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Estimated Cost ($)</label>
                          <input
                            type="number"
                            min="0"
                            value={goalForm.cost}
                            onChange={(e) => setGoalForm({ ...goalForm, cost: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">Description & Scope</label>
                          <textarea
                            rows={2}
                            placeholder="Specific deliverables, key partners, technologies or methodologies involved..."
                            value={goalForm.description}
                            onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">Success Criteria / Verifiable Proof</label>
                          <input
                            type="text"
                            placeholder="e.g., Tech Board approves RFC; zero production incidents; certification issued"
                            value={goalForm.successCriteria}
                            onChange={(e) => setGoalForm({ ...goalForm, successCriteria: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsAddingGoal(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-4 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {isSubmitting ? "Saving..." : "Add Goal"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Goal Cards List */}
                  {filteredGoals.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      <Layers className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                      <p className="font-semibold text-sm">No action items found in this category.</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Click &ldquo;Add Action Item&rdquo; above to structure high-impact milestones.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredGoals.map((goal) => {
                        const isDone = goal.status === "completed";
                        const isWorking = goal.status === "in_progress";

                        const getCategoryPill = (cat: string) => {
                          if (cat === "experiential_70") {
                            return (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300">
                                70% Experiential
                              </span>
                            );
                          }
                          if (cat === "social_20") {
                            return (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300">
                                20% Social / Exposure
                              </span>
                            );
                          }
                          if (cat === "self_learning") {
                            return (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300">
                                {t.selfLearning}
                              </span>
                            );
                          }
                          return (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                              10% Formal Learning
                            </span>
                          );
                        };

                        return (
                          <div
                            key={goal.id}
                            className={`p-4 rounded-xl border transition-all ${
                              isDone
                                ? "bg-emerald-50/40 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30 text-slate-800"
                                : isWorking
                                ? "bg-white dark:bg-gray-800 border-indigo-200 dark:border-indigo-400/30 shadow-xs"
                                : "bg-white dark:bg-gray-800 border-slate-200"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              {/* Left Checkbox & Title */}
                              <div className="flex items-start gap-3">
                                <button
                                  type="button"
                                  onClick={() => handleToggleGoalStatus(goal)}
                                  disabled={!canUpdateProgress}
                                  className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center transition border disabled:cursor-not-allowed ${
                                    isDone
                                      ? "bg-emerald-600 border-emerald-600 text-white"
                                      : isWorking
                                      ? "bg-indigo-50 dark:bg-indigo-500/10 border-indigo-500 text-indigo-600 dark:text-indigo-400"
                                      : "border-slate-300 hover:border-indigo-400 bg-white dark:bg-gray-800"
                                  }`}
                                  title={`Click to mark ${isDone ? "In Progress" : "Completed"}`}
                                >
                                  {isDone ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : isWorking ? <Clock className="w-3 h-3" /> : null}
                                </button>

                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {getCategoryPill(goal.frameworkCategory)}
                                    <span
                                      className={`text-[11px] font-semibold px-2 py-0.2 rounded ${
                                        goal.priority === "high"
                                          ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10"
                                          : goal.priority === "low"
                                          ? "text-slate-600 bg-slate-100"
                                          : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10"
                                      }`}
                                    >
                                      {goal.priority.toUpperCase()}
                                    </span>
                                    <span
                                      className={`text-[11px] font-medium px-2 py-0.2 rounded ${
                                        isDone
                                          ? "text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/20"
                                          : isWorking
                                          ? "text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-500/20"
                                          : "text-slate-600 bg-slate-100"
                                      }`}
                                    >
                                      {goal.status.replace("_", " ")}
                                    </span>
                                  </div>

                                  <h4
                                    className={`text-sm font-semibold text-slate-900 ${
                                      isDone ? "line-through text-slate-500" : ""
                                    }`}
                                  >
                                    {goal.title}
                                  </h4>

                                  {goal.frameworkCategory === "self_learning" && (goal.resourceType || goal.resourceCreator || goal.resourceUrl) && (
                                    <div data-testid="goal-resource" className="flex items-center gap-1.5 flex-wrap text-xs text-slate-700">
                                      <ResourceIcon type={goal.resourceType} className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                      {goal.resourceType && <span className="font-semibold">{resourceLabel(goal.resourceType)}</span>}
                                      {goal.resourceCreator && <span className="text-slate-500">{goal.resourceType ? "· " : ""}{goal.resourceCreator}</span>}
                                      {goal.resourceUrl && (
                                        <a
                                          href={goal.resourceUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          data-testid="goal-resource-link"
                                          className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
                                        >
                                          <ExternalLink className="w-3 h-3" /> {t.resourceOpen}
                                        </a>
                                      )}
                                    </div>
                                  )}

                                  {goal.keyResultId != null && krOptions.some((k) => k.id === goal.keyResultId) && (
                                    <p data-testid="goal-okr-chip" className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                                      <Target className="w-3 h-3" /> OKR · {krOptions.find((k) => k.id === goal.keyResultId)?.title}
                                    </p>
                                  )}

                                  {goal.description && (
                                    <p className="text-xs text-slate-600 leading-relaxed">{goal.description}</p>
                                  )}

                                  {goal.successCriteria && (
                                    <div className="text-xs text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-2">
                                      <strong className="text-slate-800">Success Criteria:</strong> {goal.successCriteria}
                                    </div>
                                  )}

                                  {goal.evidenceNotes && (
                                    <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-500/10 p-2 rounded-lg border border-emerald-200 dark:border-emerald-400/30 mt-1 flex items-start gap-1.5">
                                      <FileCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                      <div>
                                        <strong>Completion Evidence:</strong> {goal.evidenceNotes}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Right Metadata & Delete */}
                              <div className="flex flex-col items-end gap-2 shrink-0">
                                <div className="text-right text-xs text-slate-500 space-y-0.5">
                                  {goal.targetDate && (
                                    <div className="flex items-center gap-1 justify-end">
                                      <Calendar className="w-3 h-3 text-slate-400" />
                                      <span>{goal.targetDate}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-2 justify-end">
                                    <span>{goal.estimatedHours} hrs</span>
                                    {goal.cost > 0 && <span className="font-semibold text-slate-700">${goal.cost}</span>}
                                  </div>
                                </div>

                                {canManagePlan && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteGoal(goal.id)}
                                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition p-1 cursor-pointer"
                                    title="Delete action item"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Competency & Skill Gap Alignment */}
              {activeTab === "competencies" && (
                <div className="space-y-6">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">Target Role Competency Gap Analysis</h4>
                      <p className="text-xs text-slate-600">
                        Comparing current evaluated proficiency against benchmark for{" "}
                        <strong className="text-indigo-700 dark:text-indigo-300">{plan.targetRole}</strong>.
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                      Scale: 1 (Novice) to 5 (Expert)
                    </span>
                  </div>

                  {(!plan.competencies || plan.competencies.length === 0) ? (
                    <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      <Sparkles className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                      <p className="font-semibold text-sm">No skills mapped to this employee yet.</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Use the Skills & Competency Matrix tab in the top navbar to assess capabilities.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {plan.competencies.map((comp) => {
                        const gap = comp.targetScore - comp.currentScore;
                        return (
                          <div key={comp.id} className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-slate-200 shadow-xs">
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div>
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                  {comp.category}
                                </span>
                                <h5 className="font-bold text-slate-900 text-sm">{comp.name}</h5>
                              </div>
                              <span
                                className={`text-xs font-bold px-2 py-0.5 rounded ${
                                  gap > 0
                                    ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30"
                                    : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30"
                                }`}
                              >
                                {gap > 0 ? `Gap: -${gap}` : "Target Met"}
                              </span>
                            </div>

                            <p className="text-xs text-slate-500 line-clamp-2 mb-3">{comp.description}</p>

                            {/* Dual Visual Bar */}
                            <div className="space-y-1.5 text-xs">
                              <div className="flex justify-between text-slate-600">
                                <span>Current: <strong>{comp.currentScore}/5</strong></span>
                                <span>Target: <strong className="text-indigo-600 dark:text-indigo-400">{comp.targetScore}/5</strong></span>
                              </div>
                              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden relative">
                                <div
                                  className="h-full bg-slate-300 rounded-full absolute"
                                  style={{ width: `${(comp.targetScore / 5) * 100}%` }}
                                />
                                <div
                                  className="h-full bg-indigo-600 rounded-full absolute"
                                  style={{ width: `${(comp.currentScore / 5) * 100}%` }}
                                />
                              </div>
                            </div>

                            {comp.notes && (
                              <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-3 italic">
                                &ldquo;{comp.notes}&rdquo;
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Check-ins & Manager Reviews */}
              {activeTab === "reviews" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">Manager Check-in Reviews & 1-on-1 Feedback</h4>
                      <p className="text-xs text-slate-500">
                        Formal milestone checkpoints to evaluate progress, eliminate blockers, and calibrate goals.
                      </p>
                    </div>

                    {canAddReview && <button
                      type="button"
                      onClick={() => setIsAddingReview(true)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition"
                    >
                      <Plus className="w-4 h-4" /> Log New Review
                    </button>}
                  </div>

                  {/* Add Review Inline Form */}
                  {canAddReview && isAddingReview && (
                    <form
                      onSubmit={handleCreateReview}
                      className="p-5 bg-slate-50 rounded-xl border border-indigo-200 dark:border-indigo-400/30 space-y-4 animate-in fade-in duration-150"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-slate-900 text-sm">Log 1-on-1 Check-in Review</h4>
                        <button aria-label={t.excelClose}
                          type="button"
                          onClick={() => setIsAddingReview(false)}
                          className="text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Reviewer Name *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g., Sarah Jenkins"
                            value={reviewForm.reviewerName}
                            onChange={(e) => setReviewForm({ ...reviewForm, reviewerName: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Reviewer Role</label>
                          <select
                            value={reviewForm.reviewerRole}
                            onChange={(e) => setReviewForm({ ...reviewForm, reviewerRole: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          >
                            <option value="Manager">Direct Manager</option>
                            <option value="VP / Director">VP / Executive</option>
                            <option value="HR Business Partner">HR Business Partner</option>
                            <option value="Mentor">Assigned Mentor</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Overall Assessment</label>
                          <select
                            value={reviewForm.overallRating}
                            onChange={(e) => setReviewForm({ ...reviewForm, overallRating: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          >
                            <option value="Exceeding Expectations">{t.ratingExceeding}</option>
                            <option value="On Track">{t.ratingOnTrack}</option>
                            <option value="Needs Attention">{t.ratingNeedsAttention}</option>
                            <option value="Blocked">{t.ratingBlocked}</option>
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block font-medium text-slate-700 mb-1">Key Achievements & Progress</label>
                          <textarea
                            rows={2}
                            placeholder="What milestones or competencies were demonstrated since last check-in?"
                            value={reviewForm.keyAchievements}
                            onChange={(e) => setReviewForm({ ...reviewForm, keyAchievements: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block font-medium text-slate-700 mb-1">Constructive Manager Feedback *</label>
                          <textarea
                            rows={3}
                            required
                            placeholder="Specific feedback, strengths recognized, areas to lean into next..."
                            value={reviewForm.feedback}
                            onChange={(e) => setReviewForm({ ...reviewForm, feedback: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block font-medium text-slate-700 mb-1">Employee Reflections / Self-Assessment</label>
                          <textarea
                            rows={2}
                            placeholder="Employee's perspective on progress, challenges faced, or support needed..."
                            value={reviewForm.employeeReflections}
                            onChange={(e) => setReviewForm({ ...reviewForm, employeeReflections: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsAddingReview(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-4 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {isSubmitting ? "Saving..." : "Save Review"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Reviews Timeline */}
                  {(!plan.reviews || plan.reviews.length === 0) ? (
                    <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      <MessageSquare className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                      <p className="font-semibold text-sm">No review checkpoints recorded yet.</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Schedule and log periodic 1-on-1s to provide actionable growth feedback.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {plan.reviews.map((rev) => (
                        <div key={rev.id} className="p-5 bg-white dark:bg-gray-800 rounded-xl border border-slate-200 shadow-xs space-y-3">
                          <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 text-sm">{rev.reviewerName}</span>
                                <span className="text-xs text-slate-500 font-medium">({rev.reviewerRole})</span>
                              </div>
                              <div className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                <Calendar className="w-3 h-3" />
                                <span>{rev.reviewDate}</span>
                              </div>
                            </div>

                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                rev.overallRating === "Exceeding Expectations"
                                  ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30"
                                  : rev.overallRating === "Needs Attention"
                                  ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30"
                                  : "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-400/30"
                              }`}
                            >
                              {ratingLabel(t, rev.overallRating)}
                            </span>
                          </div>

                          {rev.keyAchievements && (
                            <div className="text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                              <strong className="text-slate-800">Key Achievements:</strong>{" "}
                              <span className="text-slate-700">{rev.keyAchievements}</span>
                            </div>
                          )}

                          <div className="text-xs space-y-1">
                            <span className="font-bold text-slate-800">Manager Feedback:</span>
                            <p className="text-slate-700 leading-relaxed bg-indigo-50/40 dark:bg-indigo-500/10 p-3 rounded-lg border border-indigo-100/70 dark:border-indigo-400/30">
                              {rev.feedback}
                            </p>
                          </div>

                          {rev.employeeReflections && (
                            <div className="text-xs space-y-1">
                              <span className="font-bold text-slate-800">Employee Reflections:</span>
                              <p className="text-slate-600 italic bg-amber-50/30 dark:bg-amber-500/10 p-2.5 rounded-lg border border-amber-100 dark:border-amber-400/30">
                                &ldquo;{rev.employeeReflections}&rdquo;
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Strategic Career Vision & Strengths */}
              {activeTab === "vision" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">Strategic Vision & Capability Foundation</h4>
                      <p className="text-xs text-slate-500">
                        Long-term aspirational milestones, leverageable strengths, and targeted development areas.
                      </p>
                    </div>

                    {canManagePlan && (!isEditingVision ? (
                      <button
                        type="button"
                        onClick={() => setIsEditingVision(true)}
                        data-testid="edit-vision"
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-400/30 transition cursor-pointer"
                      >
                        Edit Strategic Vision
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditingVision(false)}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                      >
                        Cancel
                      </button>
                    ))}
                  </div>

                  {!isEditingVision ? (
                    <div className="space-y-4">
                      {/* Career Vision Card */}
                      <div className="p-5 bg-gradient-to-r from-indigo-50/50 dark:from-indigo-500/10 to-purple-50/40 dark:to-purple-500/10 rounded-xl border border-indigo-100 dark:border-indigo-400/30 space-y-2">
                        <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-300 font-bold text-xs uppercase tracking-wider">
                          <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Long-term Career Vision & Target Role</span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 leading-relaxed">
                          {plan.careerVision || "No career vision documented yet."}
                        </p>
                      </div>

                      {/* Strengths & Growth Columns */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-5 bg-emerald-50/40 dark:bg-emerald-500/10 rounded-xl border border-emerald-200/80 dark:border-emerald-400/30 space-y-2">
                          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs uppercase tracking-wider">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            <span>Core Strengths to Leverage</span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            {plan.strengths || "Strengths not specified."}
                          </p>
                        </div>

                        <div className="p-5 bg-amber-50/40 dark:bg-amber-500/10 rounded-xl border border-amber-200/80 dark:border-amber-400/30 space-y-2">
                          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs uppercase tracking-wider">
                            <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            <span>High-Impact Growth Areas</span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            {plan.areasForGrowth || "Growth areas not specified."}
                          </p>
                        </div>
                      </div>

                      {/* Mentorship & Budget summary */}
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-slate-500 font-medium">Assigned Mentor:</span>
                          <div className="font-bold text-slate-900 mt-0.5">
                            {plan.mentorName || "None assigned"} {plan.mentorTitle && `(${plan.mentorTitle})`}
                          </div>
                        </div>

                        <div>
                          <span className="text-slate-500 font-medium">Allocated Learning Budget:</span>
                          <div className="font-bold text-slate-900 mt-0.5">
                            ${plan.budgetAllocated} (Spent: ${budgetSpent})
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveVision} className="p-5 bg-slate-50 rounded-xl border border-indigo-200 dark:border-indigo-400/30 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Target Role</label>
                          <input
                            type="text"
                            value={visionForm.targetRole}
                            onChange={(e) => setVisionForm({ ...visionForm, targetRole: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Period</label>
                          <input
                            type="text"
                            value={visionForm.period}
                            onChange={(e) => setVisionForm({ ...visionForm, period: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label htmlFor="vision-start-date" className="block font-medium text-slate-700 mb-1">{t.planStartDate}</label>
                          <input
                            id="vision-start-date"
                            data-testid="plan-start-date"
                            type="date"
                            value={visionForm.startDate}
                            onChange={(e) => setVisionForm({ ...visionForm, startDate: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label htmlFor="vision-end-date" className="block font-medium text-slate-700 mb-1">{t.planEndDate} *</label>
                          <input
                            id="vision-end-date"
                            data-testid="plan-end-date"
                            type="date"
                            required
                            min={visionForm.startDate || undefined}
                            value={visionForm.targetCompletionDate}
                            onChange={(e) => setVisionForm({ ...visionForm, targetCompletionDate: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">Career Vision</label>
                          <textarea
                            rows={3}
                            value={visionForm.careerVision}
                            onChange={(e) => setVisionForm({ ...visionForm, careerVision: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Strengths to Leverage</label>
                          <textarea
                            rows={3}
                            value={visionForm.strengths}
                            onChange={(e) => setVisionForm({ ...visionForm, strengths: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Areas for Targeted Growth</label>
                          <textarea
                            rows={3}
                            value={visionForm.areasForGrowth}
                            onChange={(e) => setVisionForm({ ...visionForm, areasForGrowth: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Learning Budget ($)</label>
                          <input
                            type="number"
                            value={visionForm.budgetAllocated}
                            onChange={(e) => setVisionForm({ ...visionForm, budgetAllocated: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsEditingVision(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          data-testid="save-vision"
                          className="px-4 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          {isSubmitting ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </>
        ) : null}
      </DialogPanel>
    </div>
  );
}
