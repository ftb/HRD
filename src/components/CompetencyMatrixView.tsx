"use client";

import React, { useState, useEffect } from "react";
import ExcelCatalogActions from "@/components/ExcelCatalogActions";
import ViewModeToggle, { useViewMode } from "@/components/ViewModeToggle";
import { Competency, Employee } from "@/types";
import {
  Layers,
  Sparkles,
  TrendingUp,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Plus,
  User,
  ArrowRight,
  BookOpen,
} from "lucide-react";

/** `employees` are the people whose competencies can be assessed. */
interface CompetencyMatrixViewProps {
  employees: Employee[];
}

import { ValidityBadge, isNotInUse } from "@/components/CatalogValidity";
import { useApp } from "@/context/AppContext";

/**
 * The competency matrix: the catalog (with validity badges) and the assessment of a person on each competency, current and target score.
 */
export function CompetencyMatrixView({ employees }: CompetencyMatrixViewProps) {
  const { t } = useApp();
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useViewMode("competencies");

  // Assessment modal
  const [isAssessing, setIsAssessing] = useState<boolean>(false);
  const [selectedCompId, setSelectedCompId] = useState<number | null>(null);
  const [assessEmpId, setAssessEmpId] = useState<string>("");
  const [currentScore, setCurrentScore] = useState<number>(3);
  const [targetScore, setTargetScore] = useState<number>(4);
  const [notes, setNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchCompetencies = async () => {
    setLoading(true);
    await fetchCompetenciesCore();
  };

  const fetchCompetenciesCore = async () => {
    try {
      const res = await fetch("/api/competencies");
      if (res.ok) {
        const data = await res.json();
        setCompetencies(data);
      }
    } catch (err) {
      console.error("Failed to load competencies:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompetenciesCore();
  }, []);

  const handleOpenAssess = (comp: Competency) => {
    setSelectedCompId(comp.id);
    if (employees.length > 0) setAssessEmpId(String(employees[0].id));
    setCurrentScore(3);
    setTargetScore(4);
    setNotes("");
    setIsAssessing(true);
  };

  const handleSubmitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessEmpId || !selectedCompId) return;

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/employees/${assessEmpId}/competencies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competencyId: selectedCompId,
          currentScore,
          targetScore,
          notes,
        }),
      });

      if (res.ok) {
        setSuccessMessage("Skill proficiency updated successfully!");
        setTimeout(() => setSuccessMessage(null), 3000);
        setIsAssessing(false);
        fetchCompetencies();
      }
    } catch (err) {
      console.error("Failed to save evaluation:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const categories = ["all", "Technical", "Leadership", "Communication", "Strategic", "Execution"];

  const filtered = competencies.filter((c) => {
    const matchesCat = selectedCategory === "all" || c.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch =
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header & Description */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
              <Sparkles className="w-4 h-4" />
            </span>
            <h2 className="text-xl font-bold text-slate-900">{t.competencyMatrixTitle}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            {t.competencyMatrixDesc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelCatalogActions
            kind="competencies"
            onImported={(message) => {
              setSuccessMessage(message);
              fetchCompetencies();
              setTimeout(() => setSuccessMessage(null), 4000);
            }}
          />
          {successMessage && (
            <span className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 px-3 py-1.5 rounded-xl font-semibold">
              {successMessage}
            </span>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      {/* The categories wrap instead of scrolling sideways, and the search sits below them (as in the directory) */}
      <div className="flex flex-col items-start gap-3">
        <div
          data-testid="competencies-filters"
          className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-medium w-full sm:w-fit max-w-full"
        >
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg capitalize whitespace-nowrap transition ${
                selectedCategory === cat
                  ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {cat === "all" ? "All Categories" : cat}
            </button>
          ))}
        </div>

        <div className="flex w-full items-center gap-2">
          <div className="relative w-full sm:w-64 text-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              data-testid="competencies-search"
              placeholder="Search competencies..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            />
          </div>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} testId="competencies-view" />
        </div>
      </div>

      {/* Competencies Grid */}
      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-slate-500 space-y-2">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Loading skill framework...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200">
          <Layers className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="font-semibold text-sm">No competencies match your filter.</p>
        </div>
      ) : viewMode === "table" ? (
        <div data-testid="competencies-table" className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-gray-800">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">{t.tblCompetency}</th>
                <th scope="col" className="px-4 py-3">{t.tblCategory}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.tblAvgCurrent}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.tblAvgTarget}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.tblGap}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.tblEvaluated}</th>
                <th scope="col" className="px-4 py-3 text-right">{t.actionsLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((comp) => {
                const gap = comp.gapScore || 0;
                return (
                  <tr key={comp.id} data-testid={`competency-row-${comp.id}`} className="align-top hover:bg-slate-50 dark:hover:bg-white/5">
                    <td className="min-w-56 px-4 py-3">
                      <div className="font-bold text-slate-900">{comp.name}<ValidityBadge item={comp} testId={`validity-badge-comp-${comp.id}`} /></div>
                      {comp.description && <div className="mt-0.5 line-clamp-2 max-w-md text-slate-500">{comp.description}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">{comp.category}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-900">{comp.avgCurrentScore || 0}/5</td>
                    <td className="px-4 py-3 text-right tabular-nums text-indigo-700 dark:text-indigo-300">{comp.avgTargetScore || 0}/5</td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-bold ${
                          gap > 1
                            ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-300"
                            : gap > 0
                            ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-300"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                        }`}
                      >
                        {gap > 0 ? `-${gap}` : "0"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{comp.assessedEmployeesCount || 0}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenAssess(comp)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Assess Employee
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((comp) => {
            const avgCur = comp.avgCurrentScore || 0;
            const avgTar = comp.avgTargetScore || 0;
            const gap = comp.gapScore || 0;

            return (
              <div
                key={comp.id}
                className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-400/30 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded">
                        {comp.category}
                      </span>
                      <h3 className="font-bold text-slate-900 text-base mt-1.5 leading-snug">
                        {comp.name}
                        <ValidityBadge item={comp} testId={`validity-badge-comp-${comp.id}`} />
                      </h3>
                    </div>

                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                        gap > 1
                          ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30"
                          : gap > 0
                          ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30"
                          : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30"
                      }`}
                    >
                      {gap > 0 ? `Avg Gap: -${gap}` : "Target Aligned"}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed mb-3">{comp.description}</p>

                  {/* Proficiency Dual Bar */}
                  <div className="space-y-1.5 bg-slate-50/80 p-3 rounded-xl border border-slate-100 text-xs mb-3">
                    <div className="flex justify-between text-slate-600">
                      <span>
                        Current Avg: <strong className="text-slate-900">{avgCur}/5</strong>
                      </span>
                      <span>
                        Target Avg: <strong className="text-indigo-700 dark:text-indigo-300">{avgTar}/5</strong>
                      </span>
                    </div>

                    <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden relative">
                      <div
                        className="h-full bg-indigo-200 dark:bg-indigo-500/30 rounded-full absolute"
                        style={{ width: `${(avgTar / 5) * 100}%` }}
                      />
                      <div
                        className="h-full bg-indigo-600 rounded-full absolute"
                        style={{ width: `${(avgCur / 5) * 100}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-[11px] text-slate-400 pt-1">
                      <span>{comp.assessedEmployeesCount || 0} employees evaluated</span>
                      <span>Scale 1 to 5</span>
                    </div>
                  </div>

                  {/* Benchmark criteria description */}
                  {comp.benchmarks && (
                    <div className="text-[11px] text-slate-500 bg-indigo-50/40 dark:bg-indigo-500/10 p-2.5 rounded-lg border border-indigo-100/60 dark:border-indigo-400/30 mb-4">
                      <strong className="text-indigo-900 dark:text-indigo-300 font-semibold block mb-0.5">Proficiency Benchmarks:</strong>
                      {comp.benchmarks}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-500">Record 1-on-1 rating</span>
                  <button
                    type="button"
                    onClick={() => handleOpenAssess(comp)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-400/30 transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Assess Employee
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assess Employee Competency Modal */}
      {isAssessing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">Evaluate Employee Competency</h3>
              <button
                type="button"
                onClick={() => setIsAssessing(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitAssessment} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Select Employee *</label>
                <select
                  required
                  value={assessEmpId}
                  onChange={(e) => setAssessEmpId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.title})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Current Score (1 - 5)</label>
                  <select
                    value={currentScore}
                    onChange={(e) => setCurrentScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 font-bold"
                  >
                    <option value="1">1 - Novice</option>
                    <option value="2">2 - Developing</option>
                    <option value="3">3 - Proficient</option>
                    <option value="4">4 - Advanced</option>
                    <option value="5">5 - Expert</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Target Score (1 - 5)</label>
                  <select
                    value={targetScore}
                    onChange={(e) => setTargetScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 font-bold"
                  >
                    <option value="1">1 - Novice</option>
                    <option value="2">2 - Developing</option>
                    <option value="3">3 - Proficient</option>
                    <option value="4">4 - Advanced</option>
                    <option value="5">5 - Expert</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Observation Notes / Examples</label>
                <textarea
                  rows={3}
                  placeholder="Concrete instances where the employee demonstrated or lacked this competency..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAssessing(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Save Assessment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
