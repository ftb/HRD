"use client";

import React, { useState } from "react";
import { isPrivilegedRole } from "@/lib/roles";
import { Employee } from "@/types";
import { PLAN_TEMPLATES, PlanTemplate } from "@/lib/plan-templates";
import {
  X,
  Sparkles,
  BookOpen,
  Award,
  Layers,
  Calendar,
  DollarSign,
  UserCheck,
  CheckCircle2,
} from "lucide-react";

/** `employees` are the people a plan can be created for; `onPlanCreated` runs after the plan was saved. */
interface CreatePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: Employee[];
  onPlanCreated: () => void;
}

import { useApp } from "@/context/AppContext";

/**
 * Dialog to create a plan (HR, HR Development, administrators): choose the person, optionally start from a career blueprint, set role, vision, dates and budget. POST /api/plans.
 */
export function CreatePlanModal({
  isOpen,
  onClose,
  employees,
  onPlanCreated,
}: CreatePlanModalProps) {
  const { t, role } = useApp();
  const [availableBlueprints, setAvailableBlueprints] = useState<any[]>(PLAN_TEMPLATES);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("tech-lead");
  const [employeeId, setEmployeeId] = useState<string>(employees[0]?.id ? String(employees[0].id) : "");
  const [title, setTitle] = useState<string>("2026 Technical Lead & Cloud Architecture Trajectory");
  const [targetRole, setTargetRole] = useState<string>("Technical Lead / Staff Engineer");
  const [period, setPeriod] = useState<string>("H1 2026");
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [targetCompletionDate, setTargetCompletionDate] = useState<string>("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("high");
  const [careerVision, setCareerVision] = useState<string>(
    PLAN_TEMPLATES[0].careerVision
  );
  const [strengths, setStrengths] = useState<string>(PLAN_TEMPLATES[0].strengths);
  const [areasForGrowth, setAreasForGrowth] = useState<string>(PLAN_TEMPLATES[0].areasForGrowth);
  const [budgetAllocated, setBudgetAllocated] = useState<number>(2500);
  const [mentorName, setMentorName] = useState<string>("Sarah Jenkins");
  const [mentorTitle, setMentorTitle] = useState<string>("VP of Engineering");
  const [includeStarterGoals, setIncludeStarterGoals] = useState<boolean>(true);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch dynamic blueprints from admin table
  React.useEffect(() => {
    fetch("/api/admin/blueprints")
      .then((res) => res.json())
      .then((data) => {
        // only the blueprints in use can start a new plan
        const inUse = Array.isArray(data) ? data.filter((b: { inUse?: boolean }) => b.inUse !== false) : [];
        if (inUse.length > 0) {
          setAvailableBlueprints(inUse);
        }
      })
      .catch(() => {});
  }, []);

  // Default to the first employee until one is picked explicitly
  const effectiveEmployeeId = employeeId || (employees.length > 0 ? String(employees[0].id) : "");

  if (!isOpen) return null;

  const handleApplyTemplate = (template: any) => {
    setSelectedTemplateId(String(template.id));
    setTitle(`${template.name} Plan`);
    setTargetRole(template.targetRole);
    setPeriod(template.period || "Annual 2026");
    setCareerVision(template.careerVision || "");
    setStrengths(template.strengths || "");
    setAreasForGrowth(template.areasForGrowth || "");
    setBudgetAllocated(template.budgetAllocated || 2500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrivilegedRole(role)) {
      setError(t.adminRestrictedNotice || "Only Administrator and HR can create development plans.");
      return;
    }

    if (!effectiveEmployeeId || !title || !targetRole) {
      setError("Please select an employee and fill in the title and target role.");
      return;
    }

    if (!startDate || !targetCompletionDate || targetCompletionDate < startDate) {
      setError(t.planEndRequiredError);
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      // Collect initial starter goals if option is selected
      const currentTemplate = availableBlueprints.find((t) => String(t.id) === String(selectedTemplateId));
      let goalsToSeed: any[] = [];
      if (includeStarterGoals && currentTemplate?.goals && Array.isArray(currentTemplate.goals)) {
        goalsToSeed = currentTemplate.goals.map((g: any) => ({
          ...g,
          status: "not_started",
        }));
      }

      const payload = {
        employeeId: parseInt(effectiveEmployeeId, 10),
        title,
        targetRole,
        period,
        startDate,
        targetCompletionDate,
        priority,
        careerVision,
        strengths,
        areasForGrowth,
        budgetAllocated: Number(budgetAllocated) || 0,
        mentorName,
        mentorTitle,
        goals: goalsToSeed,
      };

      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to create plan");
      }

      onPlanCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to create development plan");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl my-auto max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in-50 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-indigo-500/30">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </span>
              <h2 className="text-xl font-bold tracking-tight">Create Human Resources Development Plan</h2>
            </div>
            <p className="text-xs text-indigo-200 mt-1">
              Structure an individualized growth roadmap using 70-20-10 experiential, social, and formal learning.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-indigo-200 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-xs rounded-xl font-medium">
              {error}
            </div>
          )}

          {/* Template Chooser */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Start with an HR Career Blueprint / Blueprint Template
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {availableBlueprints.map((tmpl) => (
                <button
                  key={tmpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tmpl)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    String(selectedTemplateId) === String(tmpl.id)
                      ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/10 shadow-xs ring-1 ring-indigo-500"
                      : "border-slate-200 hover:border-indigo-200 dark:hover:border-indigo-400/30 bg-slate-50 hover:bg-white"
                  }`}
                >
                  <div className="font-bold text-xs text-slate-900 leading-tight mb-1">{tmpl.name}</div>
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium truncate">{tmpl.departmentName}</div>
                  <div className="text-[10px] text-slate-500 mt-1">{tmpl.goals?.length || 0} pre-mapped milestones</div>
                </button>
              ))}
            </div>
          </div>

          {/* Form Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Target Employee */}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Team Member *</label>
              <select
                required
                value={effectiveEmployeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} — {emp.title} ({emp.departmentName || "General"})
                  </option>
                ))}
              </select>
            </div>

            {/* Target Role */}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Role / Promotion Trajectory *</label>
              <input
                type="text"
                required
                placeholder="e.g., Staff Engineer, Senior Product Manager"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            {/* Plan Title */}
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Plan Title *</label>
              <input
                type="text"
                required
                placeholder="e.g., 2026 Technical Lead & Cloud Architecture Trajectory"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden font-medium"
              />
            </div>

            {/* Period & Priority */}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Evaluation Period</label>
              <input
                type="text"
                placeholder="e.g., H1 2026, Q2-Q3 2026, Annual 2026"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label htmlFor="plan-start-date" className="block font-medium text-slate-700 mb-1">{t.planStartDate} *</label>
              <input
                id="plan-start-date"
                data-testid="plan-start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label htmlFor="plan-end-date" className="block font-medium text-slate-700 mb-1">{t.planEndDate} *</label>
              <input
                id="plan-end-date"
                data-testid="plan-end-date"
                type="date"
                required
                min={startDate || undefined}
                value={targetCompletionDate}
                onChange={(e) => setTargetCompletionDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Strategic Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Standard / Low</option>
              </select>
            </div>

            {/* Career Vision */}
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Career Vision & Long-term Objective</label>
              <textarea
                rows={2}
                placeholder="Aspirational growth trajectory and broader organizational impact..."
                value={careerVision}
                onChange={(e) => setCareerVision(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            {/* Strengths & Areas for Growth */}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Core Strengths to Leverage</label>
              <textarea
                rows={2}
                placeholder="Proven skills, leadership traits, or execution strengths..."
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Key Areas for Targeted Growth</label>
              <textarea
                rows={2}
                placeholder="Capabilities, certifications, or competencies to develop..."
                value={areasForGrowth}
                onChange={(e) => setAreasForGrowth(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            {/* Learning Budget & Mentor */}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Approved Training Budget ($)</label>
              <input
                type="number"
                min="0"
                value={budgetAllocated}
                onChange={(e) => setBudgetAllocated(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mentor Name</label>
                <input
                  type="text"
                  placeholder="e.g., Sarah Jenkins"
                  value={mentorName}
                  onChange={(e) => setMentorName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mentor Title</label>
                <input
                  type="text"
                  placeholder="e.g., VP of Eng"
                  value={mentorTitle}
                  onChange={(e) => setMentorTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* Starter Goals Checkbox */}
          <div className="p-3 bg-indigo-50/60 dark:bg-indigo-500/10 rounded-xl border border-indigo-200/80 dark:border-indigo-400/30 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="text-slate-800">
                Pre-populate 70-20-10 starter milestones from template into this plan
              </span>
            </div>
            <input
              type="checkbox"
              checked={includeStarterGoals}
              onChange={(e) => setIncludeStarterGoals(e.target.checked)}
              className="w-4 h-4 text-indigo-600 dark:text-indigo-400 rounded cursor-pointer"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="create-plan-submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs hover:shadow transition cursor-pointer"
            >
              {isSubmitting ? "Creating Plan..." : t.newPlanBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
