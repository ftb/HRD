"use client";

import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** What is summarised: a development plan, a 1:1 meeting or the path of a person. */
type Kind = "plan" | "meeting" | "path";

/**
 * "Summarise with AI" for a plan, a 1:1 meeting or a person's path. Not shown at all unless an administrator has
 * switched the feature on and the provider is configured. The text is written by the server from what the caller can
 * read; it is shown as plain text with a reminder that an AI wrote it.
 */
export default function AiSummaryButton({ kind, subjectId, className = "" }: { kind: Kind; subjectId: number; className?: string }) {
  const { t } = useApp();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  // What was written is kept with the subject it is about, so another plan, meeting or person never shows it.
  const subject = `${kind}:${subjectId}`;
  const [result, setResult] = useState<{ subject: string; text?: string; error?: string } | null>(null);
  const text = result?.subject === subject ? result.text : undefined;
  const error = result?.subject === subject ? result.error : undefined;

  useEffect(() => {
    let current = true;
    fetch("/api/ai/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => current && setAvailable(!!status?.available))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  if (!available) return null;

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/ai/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, subjectId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setResult({ subject, error: body.code === "hourly_limit" ? t.aiSummaryLimit : t.aiSummaryError });
      else setResult({ subject, text: body.text });
    } catch {
      setResult({ subject, error: t.aiSummaryError });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`} data-testid={`ai-summary-${kind}-${subjectId}`}>
      <button
        type="button"
        data-testid={`ai-summary-button-${kind}-${subjectId}`}
        disabled={busy}
        onClick={run}
        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        {busy ? t.aiSummaryWorking : t.aiSummaryButton}
      </button>
      {error && <p role="alert" data-testid="ai-summary-error" className="text-xs font-semibold text-rose-700">{error}</p>}
      {text && (
        <div className="rounded-lg border border-indigo-200 bg-panel p-3 text-slate-900 dark:border-indigo-400/30" data-testid="ai-summary-text">
          <p className="whitespace-pre-wrap text-sm">{text}</p>
          <p className="mt-2 text-xs text-slate-500">{t.aiSummaryNotice}</p>
        </div>
      )}
    </div>
  );
}
