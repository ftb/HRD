"use client";
import React, { useState } from "react";
import { DevelopmentPlan, PlanGoal } from "@/types";
import {
  X,
  Calendar,
  Clock,
  Layers,
  Target,
  Plus,
  Trash2,
  FileCheck,
  ExternalLink,
  Check,
  Lightbulb,
  BookOpen,
  Film,
  Video,
  Headphones,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

/** Value of the key-result select that stands for "create a new key result together with this action". */
export const NEW_KEY_RESULT = "new";

const emptyNewKr = { objectiveId: "", objectiveTitle: "", title: "", unit: "", startValue: "0", targetValue: "" };

interface GoalsHookArgs {
  planId: number | null;
  /** Bumped when the key results of the plan change, so the choices of the form are read again. */
  okrVersion: number;
  setOkrVersion: (update: (version: number) => number) => void;
  /** Reloads the plan and tells the lists behind the dialog. */
  refresh: () => Promise<void>;
  setIsSubmitting: (busy: boolean) => void;
}

/**
 * State and actions of the actions tab. They live in the dialog (not in the tab) so a half-filled form survives a
 * switch of tab and the reload that follows each change.
 */
export function useGoalsTab({ planId, okrVersion, setOkrVersion, refresh, setIsSubmitting }: GoalsHookArgs) {
  const { t } = useApp();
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
  const [newKr, setNewKr] = useState(emptyNewKr);
  const [goalError, setGoalError] = useState<string>("");

  // OKR of the plan: version bumps when they change, the key results are the choices of the goal form and its chips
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
        await refresh();
      }
    } catch (err) {
      console.error("Failed to update goal:", err);
    }
  };

  // Delete goal
  const handleDeleteGoal = async (goalId: number) => {
    if (!confirm(t.pdConfirmRemoveGoal)) return;
    try {
      const res = await fetch(`/api/goals/${goalId}`, { method: "DELETE" });
      if (res.ok) {
        await refresh();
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
        await refresh();
      }
    } catch (err) {
      console.error("Failed to add goal:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    goalFilter, setGoalFilter, isAddingGoal, setIsAddingGoal, goalForm, setGoalForm, newKr, setNewKr,
    goalError, setGoalError, krOptions, objectiveOptions, handleToggleGoalStatus, handleDeleteGoal, handleCreateGoal,
  };
}

export type GoalsTabState = ReturnType<typeof useGoalsTab>;

interface GoalsTabProps {
  plan: DevelopmentPlan;
  tab: GoalsTabState;
  role: string | undefined;
  canManagePlan: boolean;
  canUpdateProgress: boolean;
  isSubmitting: boolean;
}

/** The actions of a plan by learning category (70-20-10), with the form to add one. */
export function GoalsTab({ plan, tab, role, canManagePlan, canUpdateProgress, isSubmitting }: GoalsTabProps) {
  const { t, formatMoney, currencyLabel } = useApp();
  const {
    goalFilter, setGoalFilter, isAddingGoal, setIsAddingGoal, goalForm, setGoalForm, newKr, setNewKr,
    goalError, setGoalError, krOptions, objectiveOptions, handleToggleGoalStatus, handleDeleteGoal, handleCreateGoal,
  } = tab;
  const goals = plan.goals || [];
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

  return (
    <>
        <div className="space-y-6">
          {/* Framework Overview Summary Card */}
          <div className="bg-gradient-to-r from-indigo-50/70 dark:from-indigo-500/10 via-purple-50/40 dark:via-purple-500/10 to-slate-50 p-4 rounded-xl border border-indigo-100 dark:border-indigo-400/30 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {t.pdModelTitle}
              </h3>
              <p className="text-xs text-slate-600 max-w-xl">
                {t.pdModelIntro}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300">
                {t.pdCountExp.replace("{n}", String(experientialGoals.length))}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300">
                {t.pdCountSocial.replace("{n}", String(socialGoals.length))}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                {t.pdCountFormal.replace("{n}", String(formalGoals.length))}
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
                <Plus className="w-4 h-4" /> {t.addActionItem}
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
                <h4 className="font-bold text-slate-900 text-sm">{t.pdAddActionTitle}</h4>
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
                  <label className="block font-medium text-slate-700 mb-1">{t.pdActionTitle}</label>
                  <input
                    type="text"
                    required
                    placeholder={t.pdActionTitlePh}
                    value={goalForm.title}
                    onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdFrameworkCategory}</label>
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
                  <label className="block font-medium text-slate-700 mb-1">{t.pdTargetDate}</label>
                  <input
                    type="date"
                    value={goalForm.targetDate}
                    onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdEstimatedHours}</label>
                  <input
                    type="number"
                    min="1"
                    value={goalForm.estimatedHours}
                    onChange={(e) => setGoalForm({ ...goalForm, estimatedHours: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{currencyLabel(t.pdEstimatedCost)}</label>
                  <input
                    type="number"
                    min="0"
                    value={goalForm.cost}
                    onChange={(e) => setGoalForm({ ...goalForm, cost: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">{t.pdDescriptionScope}</label>
                  <textarea
                    rows={2}
                    placeholder={t.pdDescriptionPh}
                    value={goalForm.description}
                    onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">{t.pdSuccessCriteria}</label>
                  <input
                    type="text"
                    placeholder={t.pdSuccessCriteriaPh}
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
                  {isSubmitting ? "Saving..." : t.pdAddGoalBtn}
                </button>
              </div>
            </form>
          )}

          {/* Goal Cards List */}
          {filteredGoals.length === 0 ? (
            <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <Layers className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="font-semibold text-sm">{t.pdNoActions}</p>
              <p className="text-xs text-slate-500 mt-1">
                {t.pdNoActionsHint.replace("{action}", t.addActionItem)}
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
                        {t.pdCatSocial}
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
                      {t.pdCatFormal}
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
                          title={isDone ? t.pdMarkInProgress : t.pdMarkCompleted}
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
                              <strong className="text-slate-800">{t.pdSuccessCriteriaLabel}</strong> {goal.successCriteria}
                            </div>
                          )}

                          {goal.evidenceNotes && (
                            <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-500/10 p-2 rounded-lg border border-emerald-200 dark:border-emerald-400/30 mt-1 flex items-start gap-1.5">
                              <FileCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              <div>
                                <strong>{t.pdCompletionEvidence}</strong> {goal.evidenceNotes}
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
                            {goal.cost > 0 && <span className="font-semibold text-slate-700">{formatMoney(goal.cost)}</span>}
                          </div>
                        </div>

                        {canManagePlan && (
                          <button
                            type="button"
                            onClick={() => handleDeleteGoal(goal.id)}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition p-1 cursor-pointer"
                            title={t.pdDeleteAction}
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
    </>
  );
}
