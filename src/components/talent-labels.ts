import type { TranslationDictionary } from "@/lib/i18n";
import type { BoxKey, Level, Readiness, RiskLevel } from "@/lib/talent-rules";

export function boxLabel(t: TranslationDictionary, box: BoxKey): string {
  const labels: Record<BoxKey, string> = {
    "33": t.talentBox33,
    "32": t.talentBox32,
    "31": t.talentBox31,
    "23": t.talentBox23,
    "22": t.talentBox22,
    "21": t.talentBox21,
    "13": t.talentBox13,
    "12": t.talentBox12,
    "11": t.talentBox11,
  };
  return labels[box];
}

export function levelLabel(t: TranslationDictionary, level: Level | number | null): string {
  return level === 1 ? t.talentLow : level === 2 ? t.talentMedium : level === 3 ? t.talentHigh : t.talentNotSet;
}

export function riskLabel(t: TranslationDictionary, risk: RiskLevel | null): string {
  return risk === "high" ? t.talentRiskHigh : risk === "medium" ? t.talentRiskMedium : risk === "low" ? t.talentRiskLow : t.talentRiskNone;
}

export function readinessLabel(t: TranslationDictionary, r: Readiness): string {
  return r === "ready_now" ? t.talentReadyNow : r === "1_2_years" ? t.talentReady12 : t.talentReady3;
}

export const RISK_TONE: Record<RiskLevel, string> = {
  high: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-400/30",
  medium: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-400/30",
  low: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-400/30",
};
