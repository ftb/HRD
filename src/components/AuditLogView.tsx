"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { ScrollText, RefreshCw } from "lucide-react";

/** An audit log row as /api/admin/audit returns it (`details` is parsed JSON). */
interface AuditEntry {
  id: number;
  createdAt: string;
  actorId: number | null;
  actorName: string | null;
  action: string;
  entity: string | null;
  entityId: number | null;
  details: unknown;
}

/** The details of an entry as one line of `key: value` pairs. */
function formatDetails(details: unknown): string {
  if (details === null || details === undefined) return "";
  if (typeof details === "string") return details;
  return Object.entries(details as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

/**
 * The audit log page of the administration (administrators only): newest first, 50 at a time with "load more" (keyset by id).
 */
export function AuditLogView() {
  const { t, locale } = useApp();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retention, setRetention] = useState(0);

  const fetchPage = useCallback(async (before?: number) => {
    const res = await fetch(`/api/admin/audit?limit=50${before ? `&before=${before}` : ""}`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Error");
    return res.json() as Promise<{ entries: AuditEntry[]; nextBefore: number | null; retentionMonths: number }>;
  }, []);

  // Button handlers: refresh from the top, or add the next page.
  const load = async (before?: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPage(before);
      setRetention(data.retentionMonths);
      setEntries((prev) => (before ? [...prev, ...data.entries] : data.entries));
      setNext(data.nextBefore);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchPage()
      .then((data) => {
        if (cancelled) return;
        setEntries(data.entries);
        setNext(data.nextBefore);
        setRetention(data.retentionMonths);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Error"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4 animate-in fade-in duration-200" data-testid="audit-log">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
            <ScrollText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">{t.auditTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{t.auditDesc}</p>
            {retention > 0 && (
              <p className="text-xs text-slate-500" data-testid="audit-retention">
                {t.auditRetention.replace("{months}", String(retention))}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => load()}
          className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {t.auditRefresh}
        </button>
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="text-slate-500 border-b border-slate-200">
              <th className="py-2 pr-3 font-semibold">{t.auditWhen}</th>
              <th className="py-2 pr-3 font-semibold">{t.auditWho}</th>
              <th className="py-2 pr-3 font-semibold">{t.auditAction}</th>
              <th className="py-2 font-semibold">{t.auditDetails}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-slate-100 align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-slate-600">
                  {new Date(e.createdAt).toLocaleString(locale)}
                </td>
                <td className="py-2 pr-3 text-slate-800">{e.actorName ?? (e.actorId ? `#${e.actorId}` : "—")}</td>
                <td className="py-2 pr-3 font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                  {e.action}
                  {e.entityId ? <span className="text-slate-400"> #{e.entityId}</span> : null}
                </td>
                <td className="py-2 text-slate-600 break-words">{formatDetails(e.details)}</td>
              </tr>
            ))}
            {!loading && entries.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400">
                  {t.auditEmpty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {next && (
        <div className="text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => load(next)}
            className="px-4 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs disabled:opacity-50 cursor-pointer"
          >
            {t.auditLoadMore}
          </button>
        </div>
      )}
    </div>
  );
}
