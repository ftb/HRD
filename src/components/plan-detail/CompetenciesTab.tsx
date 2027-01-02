"use client";
import { DevelopmentPlan } from "@/types";
import { Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The "skills" tab of a plan: current level against the benchmark of the target role, competency by competency. */
export function CompetenciesTab({ plan }: { plan: DevelopmentPlan }) {
  const { t } = useApp();
  return (
    <>
        <div className="space-y-6">
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">{t.pdGapTitle}</h4>
              <p className="text-xs text-slate-600">
                {t.pdGapIntro}{" "}
                <strong className="text-indigo-700 dark:text-indigo-300">{plan.targetRole}</strong>.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
              {t.pdScale}
            </span>
          </div>

          {(!plan.competencies || plan.competencies.length === 0) ? (
            <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <Sparkles className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="font-semibold text-sm">{t.pdNoSkills}</p>
              <p className="text-xs text-slate-500 mt-1">
                {t.pdNoSkillsHint}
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
                        {gap > 0 ? `${t.pdGap} -${gap}` : t.pdTargetMet}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 line-clamp-2 mb-3">{comp.description}</p>

                    {/* Dual Visual Bar */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>{t.pdCurrent} <strong>{comp.currentScore}/5</strong></span>
                        <span>{t.pdTarget} <strong className="text-indigo-600 dark:text-indigo-400">{comp.targetScore}/5</strong></span>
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
    </>
  );
}
