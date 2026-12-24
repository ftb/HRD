"use client";

import React, { useEffect, useState } from "react";
import { AnalyticsData } from "@/types";
import { useApp } from "@/context/AppContext";
import { formatPlanDate } from "@/lib/dates";
import { ratingLabel } from "@/components/rating-labels";
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Users,
  Award,
  Layers,
  Sparkles,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  ArrowUpRight,
  ShieldCheck,
  Briefcase,
} from "lucide-react";

/**
 * Statistics read from /api/analytics (which limits them to what the caller may see): the totals, an overview by department, the competency gaps and the feed of the latest check-ins.
 */
export function AnalyticsView() {
  const { t, locale } = useApp();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = async () => {
    setLoading(true);
    await fetchAnalyticsCore();
  };

  const fetchAnalyticsCore = async () => {
    try {
      const res = await fetch("/api/analytics");
      if (!res.ok) throw new Error("Failed to load analytics");
      const json = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalyticsCore();
  }, []);

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3 text-slate-500">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium">Synthesizing organization talent & capability data...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 text-center text-rose-600 dark:text-rose-400 bg-white dark:bg-gray-800 rounded-2xl border border-rose-200 dark:border-rose-400/30">
        <p className="font-semibold">{error || "No data available"}</p>
        <button
          onClick={fetchAnalytics}
          className="mt-3 px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-xs"
        >
          Retry
        </button>
      </div>
    );
  }

  const {
    totalEmployees,
    totalPlans,
    activePlans,
    completedPlans,
    totalBudgetAllocated,
    totalBudgetSpent,
    avgCompletion,
    frameworkStats,
    draftPlans,
    overduePlans,
    overduePlanList,
    departmentBreakdown,
    skillGaps,
    recentReviews,
  } = data;

  const budgetPct =
    totalBudgetAllocated > 0
      ? Math.round((totalBudgetSpent / totalBudgetAllocated) * 100)
      : 0;

  const totalGoalsCount =
    (frameworkStats?.experiential?.total || 0) +
    (frameworkStats?.social?.total || 0) +
    (frameworkStats?.formal?.total || 0);

  const expPct =
    totalGoalsCount > 0
      ? Math.round(((frameworkStats?.experiential?.total || 0) / totalGoalsCount) * 100)
      : 0;
  const socPct =
    totalGoalsCount > 0
      ? Math.round(((frameworkStats?.social?.total || 0) / totalGoalsCount) * 100)
      : 0;
  const forPct =
    totalGoalsCount > 0
      ? Math.round(((frameworkStats?.formal?.total || 0) / totalGoalsCount) * 100)
      : 0;

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Executive KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 */}
        <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.activeGrowthPlans}</span>
            <div className="p-2 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <CompassIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{activePlans}</div>
          <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
            <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{totalPlans} {t.totalPlansCount}</span>
            <span>across {totalEmployees} team members</span>
          </div>
          <div className="absolute -bottom-2 -right-2 w-16 h-16 bg-indigo-50/50 dark:bg-indigo-500/10 rounded-full blur-xl pointer-events-none" />
        </div>

        {/* KPI 2 */}
        <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.avgCompletion}</span>
            <div className="p-2 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{avgCompletion}%</div>
          <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{completedPlans} {t.statusCompleted.toLowerCase()}</span>
            <span>plans fully signed off</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-3 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${avgCompletion}%` }} />
          </div>
        </div>

        {/* KPI 3 */}
        <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.budgetUtilized}</span>
            <div className="p-2 bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-xl">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">
            ${totalBudgetSpent.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
            <span>of ${totalBudgetAllocated.toLocaleString()} allocated</span>
            <span className="font-semibold text-amber-700 dark:text-amber-300">({budgetPct}%)</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-3 overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full" style={{ width: `${budgetPct}%` }} />
          </div>
        </div>

        {/* KPI 4 */}
        <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.topSkillNeed}</span>
            <div className="p-2 bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-xl">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>
          <div className="text-sm font-bold text-slate-900 truncate">
            {skillGaps[0]?.name || "People Leadership & Coaching"}
          </div>
          <div className="text-xs text-purple-700 dark:text-purple-300 font-semibold mt-1">
            Average Gap: {skillGaps[0]?.gap || 1.8} points on 1-5 scale
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Identified across evaluated departments</p>
        </div>
      </div>

      {/* Draft plans and plans behind schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div data-testid="stat-draft-plans" className="self-start bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.draftPlans}</span>
            <div className="p-2 bg-slate-100 dark:bg-slate-500/10 text-slate-600 dark:text-slate-300 rounded-xl">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div data-testid="stat-draft-count" className="text-2xl font-black text-slate-900">{draftPlans ?? 0}</div>
          <p className="text-xs text-slate-500 mt-1">{t.draftPlansHint}</p>
        </div>

        <div data-testid="stat-overdue-plans" className="lg:col-span-2 bg-white dark:bg-gray-800 p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold tracking-wider uppercase">{t.overduePlans}</span>
            <div className="p-2 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-xl">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline gap-3 flex-wrap">
            <div data-testid="stat-overdue-count" className="text-2xl font-black text-slate-900">{overduePlans ?? 0}</div>
            <p className="text-xs text-slate-500">{t.overduePlansHint}</p>
          </div>
          {(overduePlanList?.length ?? 0) === 0 ? (
            <p className="text-xs text-slate-400 mt-3">{t.overdueNone}</p>
          ) : (
            <ul data-testid="stat-overdue-list" className="mt-3 divide-y divide-slate-100 dark:divide-gray-700">
              {overduePlanList.map((p) => (
                <li
                  key={p.id}
                  className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_9.5rem_10.5rem] items-center gap-x-4 gap-y-1 text-xs"
                >
                  <div className="min-w-0 col-span-2 sm:col-span-1">
                    <div className="font-semibold text-slate-900 truncate">
                      {p.employeeName} <span className="font-normal tabular-nums text-slate-400">· {p.completionPercentage}%</span>
                    </div>
                    <div className="text-slate-500 truncate">
                      {p.title}{p.departmentName ? ` · ${p.departmentName}` : ""}
                    </div>
                  </div>
                  <div data-testid="stat-overdue-days" className="sm:text-right font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    {t.overdueDaysLate.replace("{n}", String(p.daysLate))}
                  </div>
                  <div className="text-right tabular-nums whitespace-nowrap text-slate-500">
                    {t.overdueDue.replace("{date}", formatPlanDate(p.targetCompletionDate, locale))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 70-20-10 Learning Framework Interactive Deep-Dive */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30">
                Core HR Philosophy
              </span>
              <h3 className="text-lg font-bold text-slate-900">
                {t.frameworkTitle}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              {t.frameworkDescription}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700">Total Milestones Tracked:</span>
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-900 font-bold">
              {totalGoalsCount}
            </span>
          </div>
        </div>

        {/* 3 Pillars Visual Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* 70% Experiential */}
          <div className="p-5 rounded-xl border border-indigo-200 dark:border-indigo-400/30 bg-indigo-50/40 dark:bg-indigo-500/10 space-y-3 relative">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-indigo-600 text-white">
                70% Experiential
              </span>
              <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300">
                {expPct}% of active goals
              </span>
            </div>
            <h4 className="font-bold text-slate-900 text-sm">On-the-Job Experience</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Real-world stretch projects, cross-functional squad ownership, architectural migrations, and production releases.
            </p>
            <div className="pt-2 border-t border-indigo-100 dark:border-indigo-400/30 flex items-center justify-between text-xs">
              <span className="text-slate-500">Progress:</span>
              <span className="font-bold text-indigo-900 dark:text-indigo-300">
                {frameworkStats?.experiential?.completed || 0} / {frameworkStats?.experiential?.total || 0} completed
              </span>
            </div>
          </div>

          {/* 20% Social */}
          <div className="p-5 rounded-xl border border-purple-200 dark:border-purple-400/30 bg-purple-50/40 dark:bg-purple-500/10 space-y-3 relative">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-purple-600 text-white">
                20% Social
              </span>
              <span className="text-xs font-bold text-purple-800 dark:text-purple-300">
                {socPct}% of active goals
              </span>
            </div>
            <h4 className="font-bold text-slate-900 text-sm">Exposure & Mentorship</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              1-on-1 executive shadowing, reverse mentoring, peer code reviews, community of practice leadership, and 360 feedback.
            </p>
            <div className="pt-2 border-t border-purple-100 dark:border-purple-400/30 flex items-center justify-between text-xs">
              <span className="text-slate-500">Progress:</span>
              <span className="font-bold text-purple-900 dark:text-purple-300">
                {frameworkStats?.social?.completed || 0} / {frameworkStats?.social?.total || 0} completed
              </span>
            </div>
          </div>

          {/* 10% Formal */}
          <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-400/30 bg-emerald-50/40 dark:bg-emerald-500/10 space-y-3 relative">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-emerald-600 text-white">
                10% Formal
              </span>
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {forPct}% of active goals
              </span>
            </div>
            <h4 className="font-bold text-slate-900 text-sm">Formal Education & Courses</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Accredited certifications (AWS, SHRM, Harvard), structured cohort academies, workshops, and domain book clubs.
            </p>
            <div className="pt-2 border-t border-emerald-100 dark:border-emerald-400/30 flex items-center justify-between text-xs">
              <span className="text-slate-500">Progress:</span>
              <span className="font-bold text-emerald-900 dark:text-emerald-300">
                {frameworkStats?.formal?.completed || 0} / {frameworkStats?.formal?.total || 0} completed
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Self-learning initiatives (books, films, videos, podcasts): outside the 70-20-10 shares */}
      <div data-testid="stat-self-learning" className="-mt-2 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs px-5 py-3 flex items-center gap-x-4 gap-y-1 flex-wrap text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
          <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" /> {t.selfLearning}
        </span>
        <span data-testid="stat-self-learning-summary" className="text-slate-600">
          {t.selfLearningSummary
            .replace("{total}", String(frameworkStats?.selfLearning?.total ?? 0))
            .replace("{done}", String(frameworkStats?.selfLearning?.completed ?? 0))}
        </span>
        <span className="text-slate-500 tabular-nums">
          {t.resourceBook} {frameworkStats?.selfLearning?.byType?.book ?? 0} · {t.resourceFilm} {frameworkStats?.selfLearning?.byType?.film ?? 0} · {t.resourceVideo} {frameworkStats?.selfLearning?.byType?.video ?? 0} · {t.resourcePodcast} {frameworkStats?.selfLearning?.byType?.podcast ?? 0}
        </span>
      </div>

      {/* Two-column layout: Department Capabilities & Top Skill Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Department Breakdown Table (2 cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-base">{t.analyticsDeptOverview}</h3>
            <span className="text-xs text-slate-500">{t.analyticsDeptsTracked.replace("{count}", String(departmentBreakdown.length))}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="pb-3">{t.analyticsColDepartment}</th>
                  <th className="pb-3">{t.analyticsColTeamSize}</th>
                  <th className="pb-3">{t.analyticsColActivePlans}</th>
                  <th className="pb-3">{t.analyticsColBudget}</th>
                  <th className="pb-3 text-right">{t.analyticsColCompletion}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentBreakdown.map((dept) => (
                  <tr key={dept.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 font-semibold text-slate-900">
                      {dept.name}
                      <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-600 font-normal">
                        {dept.code}
                      </span>
                    </td>
                    <td className="py-3 text-slate-600">{t.analyticsMembers.replace("{count}", String(dept.headcount))}</td>
                    <td className="py-3">
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">{dept.plansCount}</span>
                    </td>
                    <td className="py-3 text-slate-600">
                      ${dept.budgetSpent.toLocaleString()} / ${dept.budgetAllocated.toLocaleString()}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <span className="font-bold text-slate-800">{dept.avgCompletion}%</span>
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full"
                            style={{ width: `${dept.avgCompletion}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Skill Gaps (1 col) */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-base">{t.analyticsSkillGaps}</h3>
            <span className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{t.analyticsScale}</span>
          </div>
          <p className="text-xs text-slate-500">
            {t.analyticsSkillGapsIntro}
          </p>

          <div className="space-y-4">
            {skillGaps.map((gap) => (
              <div key={gap.id} className="space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 uppercase">
                      {gap.category}
                    </span>
                    <h5 className="font-bold text-slate-900 leading-tight">{gap.name}</h5>
                  </div>
                  <span className="text-xs font-black text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 rounded shrink-0">
                    {t.analyticsGap.replace("{gap}", String(gap.gap))}
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>{t.analyticsCurrent}: <strong>{gap.avgCurrent}</strong></span>
                  <span>{t.analyticsTarget}: <strong>{gap.avgTarget}</strong></span>
                </div>

                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-slate-300 rounded-full absolute"
                    style={{ width: `${(gap.avgTarget / 5) * 100}%` }}
                  />
                  <div
                    className="h-full bg-indigo-600 rounded-full absolute"
                    style={{ width: `${(gap.avgCurrent / 5) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Manager & Mentor Check-ins Feed */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-base">{t.analyticsFeedTitle}</h3>
            <p className="text-xs text-slate-500">{t.analyticsFeedSubtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {recentReviews.slice(0, 3).map((review) => (
            <div key={review.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2 text-xs">
              <div className="space-y-1.5">
                <div className="min-w-0">
                  <h5 className="font-bold text-slate-900 truncate">{review.employeeName}</h5>
                  <span className="text-slate-500 text-[11px] truncate block">
                    {t.analyticsReviewer}: {review.reviewerName} ({review.reviewerRole})
                  </span>
                </div>
                <span
                  data-testid="feed-rating"
                  className={`inline-block max-w-full px-2 py-0.5 rounded text-[10px] font-bold break-words ${
                    review.overallRating === "Exceeding Expectations"
                      ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                      : review.overallRating === "Needs Attention" || review.overallRating === "Blocked"
                      ? "bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300"
                      : "bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300"
                  }`}
                >
                  {ratingLabel(t, review.overallRating)}
                </span>
              </div>

              <p className="text-slate-600 italic line-clamp-3 bg-white dark:bg-gray-800 p-2.5 rounded-lg border border-slate-100">
                &ldquo;{review.feedback}&rdquo;
              </p>

              <div className="text-[11px] text-slate-400 flex items-center gap-1 pt-1">
                <Calendar className="w-3 h-3" />
                <span>{formatPlanDate(review.reviewDate, locale)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A compass drawn inline, the icon of the "active plans" KPI card. */
function CompassIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}
