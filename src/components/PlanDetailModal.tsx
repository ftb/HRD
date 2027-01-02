"use client";

import { GoalsTab, useGoalsTab } from "@/components/plan-detail/GoalsTab";
import { CompetenciesTab } from "@/components/plan-detail/CompetenciesTab";
import { ReviewsTab } from "@/components/plan-detail/ReviewsTab";
import { VisionTab } from "@/components/plan-detail/VisionTab";
import { DialogPanel } from "@/components/DialogPanel";
import PlanOkrPanel from "@/components/PlanOkrPanel";
import { isPrivilegedRole } from "@/lib/roles";
import AiSummaryButton from "@/components/AiSummaryButton";
import React, { useState } from "react";
import { DevelopmentPlan } from "@/types";
import {
  X,
  CheckCircle2,
  Award,
  Layers,
  Target,
  FileCheck,
  MessageSquare,
  AlertCircle,
  Briefcase,
  Printer,
  Sparkles,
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

export function PlanDetailModal({ planId, onClose, onPlanUpdated }: PlanDetailModalProps) {
  const { t, locale, role, formatMoney } = useApp();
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

  // OKR of the plan: the version bumps when they change (the panel and the form of the actions read it again)
  const [okrVersion, setOkrVersion] = useState<number>(0);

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
      setError(err.message || t.errSomethingWrong);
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
        if (!cancelled) setError(err.message || t.errSomethingWrong);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [planId, applyPlan]);

  // Reloads the plan and tells the lists behind the dialog: what every change ends with.
  const refresh = async () => {
    await fetchPlanDetail();
    onPlanUpdated();
  };

  const goalsTab = useGoalsTab({ planId, okrVersion, setOkrVersion, refresh, setIsSubmitting });

  if (!planId) return null;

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
                {plan?.title || t.pdDefaultTitle}
              </h2>
              <div className="flex items-center gap-2 text-sm text-indigo-200 mt-1">
                <span>{plan?.employeeName}</span>
                <span>&bull;</span>
                <span className="text-gray-300">{plan?.employeeTitle}</span>
                <span>&bull;</span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                  <Award className="w-4 h-4" /> {t.pdTarget} {plan?.targetRole}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="p-2 rounded-xl text-gray-300 hover:text-white hover:bg-white/10 dark:hover:bg-white/10 transition text-xs flex items-center gap-1"
              title={t.pdPrintSave}
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">{t.pdPrint}</span>
            </button>
            <button aria-label={t.excelClose}
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 dark:hover:bg-white/10 transition"
              title={t.excelClose}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Loading / Error States */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-500 space-y-3">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium">{t.pdLoading}</p>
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
                    {formatMoney(budgetSpent)}{" "}
                    <span className="text-xs font-normal text-slate-500">/ {formatMoney(budgetAllocated)}</span>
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
                  title={plan.managerSignoff ? t.signaturesFinal : canSignAsManager ? t.pdSignAsManager : t.pdCannotSignAsManager}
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
                  title={plan.employeeSignoff ? t.signaturesFinal : canSignAsEmployee ? t.pdSignAsEmployee : t.pdCannotSignAsEmployee}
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
                  {goalsTab.krOptions.length > 0 ? ` (${goalsTab.krOptions.length})` : ""}
                </span>
              </button>
            </div>

            {/* Modal Body / Tab Contents */}
            <div className="p-6 overflow-y-auto grow space-y-6">
              <AiSummaryButton kind="plan" subjectId={planId} />
              {activeTab === "okr" && <PlanOkrPanel planId={planId} version={okrVersion} onChanged={() => setOkrVersion((v) => v + 1)} />}

              {/* TAB 1: 70-20-10 Goals */}
              {activeTab === "goals" && (
                <GoalsTab plan={plan} tab={goalsTab} role={role} canManagePlan={canManagePlan} canUpdateProgress={canUpdateProgress} isSubmitting={isSubmitting} />
              )}

              {activeTab === "competencies" && <CompetenciesTab plan={plan} />}

              {activeTab === "reviews" && (
                <ReviewsTab
                  plan={plan}
                  planId={planId}
                  canAddReview={canAddReview}
                  reviewForm={reviewForm}
                  setReviewForm={setReviewForm}
                  isAddingReview={isAddingReview}
                  setIsAddingReview={setIsAddingReview}
                  isSubmitting={isSubmitting}
                  setIsSubmitting={setIsSubmitting}
                  refresh={refresh}
                />
              )}

              {activeTab === "vision" && (
                <VisionTab
                  plan={plan}
                  canManagePlan={canManagePlan}
                  visionForm={visionForm}
                  setVisionForm={setVisionForm}
                  isEditingVision={isEditingVision}
                  setIsEditingVision={setIsEditingVision}
                  isSubmitting={isSubmitting}
                  handleSaveVision={handleSaveVision}
                />
              )}
            </div>
          </>
        ) : null}
      </DialogPanel>
    </div>
  );
}
