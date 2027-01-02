"use client";

import React from "react";
import { DevelopmentPlan } from "@/types";
import { useApp } from "@/context/AppContext";
import { formatPlanDate, formatSignedDate } from "@/lib/dates";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  UserCheck,
  Award,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  FileCheck,
} from "lucide-react";

/** `onSelect` opens the plan (the detail dialog). */
interface PlanCardProps {
  plan: DevelopmentPlan;
  onSelect: (plan: DevelopmentPlan) => void;
}

/**
 * A plan as a card of the plans list: person, title, status, dates, completion, budget and the state of the two signatures.
 */
export function PlanCard({ plan, onSelect }: PlanCardProps) {
  const { t, locale, formatMoney } = useApp();

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30">
            <CheckCircle2 className="w-3 h-3" /> {t.statusCompleted}
          </span>
        );
      case "under_review":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30">
            <Clock className="w-3 h-3" /> {t.statusUnderReview}
          </span>
        );
      case "needs_attention":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30">
            <AlertCircle className="w-3 h-3" /> {t.statusNeedsAttention}
          </span>
        );
      case "draft":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            {t.statusDraft}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-400/30">
            <TrendingUp className="w-3 h-3" /> {t.statusInProgress}
          </span>
        );
    }
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case "high":
        return <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 rounded">{t.priorityHigh}</span>;
      case "low":
        return <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">{t.priorityLow}</span>;
      default:
        return <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded">{t.priorityMedium}</span>;
    }
  };

  const pct = plan.completionPercentage || 0;
  const budgetSpent = plan.budgetSpent ?? plan.calculatedBudgetSpent ?? 0;
  const budgetAllocated = plan.budgetAllocated || 2000;

  return (
    <div
      onClick={() => onSelect(plan)}
      className="group bg-white dark:bg-gray-800 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-400/30 transition-all duration-200 flex flex-col justify-between cursor-pointer overflow-hidden"
    >
      <div className="p-5">
        {/* Top bar: Employee Info & Status */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            {plan.employeeAvatar ? (
              <img
                src={plan.employeeAvatar}
                alt={plan.employeeName || "Employee"}
                className="w-11 h-11 rounded-full object-cover border-2 border-indigo-100 dark:border-indigo-400/30"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center text-sm">
                {plan.employeeName ? plan.employeeName.charAt(0) : "E"}
              </div>
            )}
            <div>
              <h4 className="font-semibold text-slate-900 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {plan.employeeName}
              </h4>
              <p className="text-xs text-slate-500">
                {plan.employeeTitle || t.cardTeamMember} &bull;{" "}
                <span className="font-medium text-slate-700">{plan.departmentName || "Engineering"}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {getStatusBadge(plan.status)}
            {getPriorityBadge(plan.priority)}
          </div>
        </div>

        {/* Plan Title & Target Career Goal */}
        <div className="mb-4">
          <h3 className="font-bold text-slate-900 text-base leading-snug line-clamp-1 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition">
            {plan.title}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-indigo-900 dark:text-indigo-300 font-medium bg-indigo-50/70 dark:bg-indigo-500/10 p-2 rounded-lg border border-indigo-100 dark:border-indigo-400/30">
            <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">{t.targetRoleLabel}: <strong className="text-indigo-800 dark:text-indigo-300">{plan.targetRole}</strong></span>
          </div>
        </div>

        {/* Career Vision snippet */}
        {plan.careerVision && (
          <p className="text-xs text-slate-600 line-clamp-2 mb-4 bg-slate-50/70 p-2.5 rounded-lg border border-slate-100 italic">
            &ldquo;{plan.careerVision}&rdquo;
          </p>
        )}

        {/* Progress bar */}
        <div className="space-y-1.5 mb-4">
          <div className="flex justify-between text-xs">
            <span className="text-slate-500 font-medium">{t.goalCompletion}</span>
            <span className="font-bold text-slate-800">
              {pct}% {plan.totalGoals !== undefined && `(${plan.completedGoals}/${plan.totalGoals} goals)`}
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                pct === 100
                  ? "bg-emerald-500"
                  : pct >= 50
                  ? "bg-indigo-600"
                  : "bg-blue-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Key Plan Metadata Grid */}
        <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5 text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{plan.period}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-600">
            <Coins className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              {formatMoney(budgetSpent)} / {formatMoney(budgetAllocated)}
            </span>
          </div>
          {plan.targetCompletionDate && (
            <div data-testid="plan-card-end" className="flex items-center gap-1.5 text-slate-600 col-span-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                {t.planEndsOn}: <strong className="font-medium text-slate-700">{formatPlanDate(plan.targetCompletionDate, locale)}</strong>
              </span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-slate-600 col-span-2">
            <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              {t.mentorLabel}: <strong className="font-medium text-slate-700">{plan.mentorName || "Unassigned"}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Footer bar with sign-off statuses & Action button */}
      <div className="bg-slate-50/80 px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={`flex items-center gap-1 font-medium ${
              plan.managerSignoff ? "text-emerald-700 dark:text-emerald-300" : "text-slate-400"
            }`}
            title={plan.managerSignoff ? `${t.signedOn} ${formatSignedDate(plan.managerSignedAt, locale)}`.trim() : `${t.managerSignoff}: ${t.pending}`}
          >
            <FileCheck className="w-3.5 h-3.5" /> {t.managerSignoff}: {plan.managerSignoff ? `${t.signed}${plan.managerSignedAt ? ` ${formatSignedDate(plan.managerSignedAt, locale, true)}` : ""}` : t.pending}
          </span>
          <span
            className={`flex items-center gap-1 font-medium ${
              plan.employeeSignoff ? "text-emerald-700 dark:text-emerald-300" : "text-slate-400"
            }`}
            title={plan.employeeSignoff ? `${t.signedOn} ${formatSignedDate(plan.employeeSignedAt, locale)}`.trim() : `${t.employeeSignoff}: ${t.pending}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> {t.employeeSignoff}: {plan.employeeSignoff ? `${t.signed}${plan.employeeSignedAt ? ` ${formatSignedDate(plan.employeeSignedAt, locale, true)}` : ""}` : t.pending}
          </span>
        </div>

        <button
          type="button"
          className="flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 group-hover:translate-x-0.5 transition"
        >
          {t.viewRoadmap} <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
