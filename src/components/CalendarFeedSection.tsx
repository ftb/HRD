"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Copy } from "lucide-react";
import { useApp } from "@/context/AppContext";

/**
 * The personal calendar link in the profile (Preferences): make it, see it once, replace it or remove it. The link is
 * an iCalendar feed that Outlook subscribes to; only its hash is stored, so after the first view it cannot be shown again.
 */
export default function CalendarFeedSection() {
  const { t, locale } = useApp();
  const [state, setState] = useState<{ exists: boolean; lastFetchedAt: number | null } | null>(null);
  const [created, setCreated] = useState<{ url: string; webcalUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/calendar-feed", { cache: "no-store" });
    if (res.ok) setState(await res.json());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  async function make() {
    if (state?.exists && !confirm(t.cfRotateConfirm)) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/calendar-feed", { method: "POST" });
      if (!res.ok) return setFailed(true);
      const data = await res.json();
      setCreated({ url: data.url, webcalUrl: data.webcalUrl });
      setCopied(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(t.cfRemoveConfirm)) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/calendar-feed", { method: "DELETE" });
      if (!res.ok) return setFailed(true);
      setCreated(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (!state) return null;
  return (
    <div data-testid="calendar-feed" className="pt-5 border-t border-slate-100 flex items-start gap-3">
      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
        <CalendarDays className="w-5 h-5" />
      </div>
      <div className="flex-1 space-y-2">
        <p className="text-sm font-bold text-slate-900">{t.cfTitle}</p>
        <p className="text-xs text-slate-500">{t.cfIntro}</p>
        <p className="text-xs text-slate-600" data-testid="calendar-feed-state">
          {state.exists ? t.cfActive : t.cfNone}
          {state.exists && ` ${state.lastFetchedAt ? t.cfLast.replace("{date}", new Date(state.lastFetchedAt).toLocaleString(locale)) : t.cfNeverFetched}`}
        </p>

        {created && (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-400/30 dark:bg-emerald-500/10" data-testid="calendar-feed-created">
            <p className="text-xs font-bold text-emerald-800">{t.cfCreated}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded-lg bg-white px-3 py-2 text-xs text-slate-800 dark:bg-gray-800 dark:text-slate-100" data-testid="calendar-feed-url">
                {created.url}
              </code>
              <button type="button" onClick={() => void copy(created.url)} className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-gray-800">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t.intCopied : t.intCopy}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <a href={created.webcalUrl} data-testid="calendar-feed-webcal" className="font-bold text-indigo-600 underline">
                {t.cfOpen}
              </a>
              <span className="text-emerald-800">{t.cfHow}</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void make()} data-testid="calendar-feed-make" className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
            {state.exists ? t.cfRotate : t.cfCreate}
          </button>
          {state.exists && (
            <button type="button" disabled={busy} onClick={() => void remove()} data-testid="calendar-feed-remove" className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50">
              {t.cfRemove}
            </button>
          )}
        </div>
        {failed && (
          <p className="text-xs font-semibold text-rose-600" data-testid="calendar-feed-error">
            {t.cfError}
          </p>
        )}
      </div>
    </div>
  );
}
