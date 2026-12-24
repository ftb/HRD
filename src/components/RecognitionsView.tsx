"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, Lock, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { RECOGNITION_VALUES } from "@/lib/recognitions";

/** A recognition as returned by the API; `canDelete` is worked out on the server. */
interface Item {
  id: number;
  recipientId: number;
  recipientName: string;
  giverName: string | null;
  message: string;
  value: string | null;
  visibility: string;
  createdAt: string;
  canDelete: boolean;
}
/** A page of recognitions; `nextBefore` is the id to ask for the next (older) page, null at the end. */
interface Page {
  items: Item[];
  nextBefore: number | null;
}
/** Which list is shown: the company board, the ones received or the ones given by the caller. */
type Scope = "board" | "received" | "given";

/** Classes of the text fields of the page. */
const inputClass = "w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-hidden";

/** The recognitions: the company board, the ones received and the ones given, and the form to thank a colleague. */
export default function RecognitionsView() {
  const { t, locale } = useApp();
  const [scope, setScope] = useState<Scope>("board");
  const [items, setItems] = useState<Item[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: number; name: string; title: string | null }[]>([]);
  const [recipient, setRecipient] = useState<{ id: number; name: string } | null>(null);
  const [form, setForm] = useState({ value: "", message: "", visibility: "public" });

  const label: Record<string, string> = {
    teamwork: t.recognitionsValueTeamwork,
    innovation: t.recognitionsValueInnovation,
    customer: t.recognitionsValueCustomer,
    ownership: t.recognitionsValueOwnership,
    learning: t.recognitionsValueLearning,
    leadership: t.recognitionsValueLeadership,
  };

  const fetchPage = useCallback(async (s: Scope, before?: number): Promise<Page> => {
    const res = await fetch(`/api/recognitions?scope=${s}${before ? `&before=${before}` : ""}`, { cache: "no-store" });
    if (!res.ok) throw new Error("load");
    return res.json();
  }, []);

  useEffect(() => {
    let current = true;
    fetchPage(scope)
      .then((page) => {
        if (!current) return;
        setItems(page.items);
        setNext(page.nextBefore);
        setLoaded(true);
        setError(null);
      })
      .catch(() => current && setError(t.recognitionsLoadError));
    return () => {
      current = false;
    };
  }, [scope, reload, fetchPage, t]);

  useEffect(() => {
    if (recipient || query.trim().length < 2) return;
    let current = true;
    const handle = setTimeout(() => {
      fetch(`/api/recognitions/people?q=${encodeURIComponent(query.trim())}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : []))
        .then((list) => current && setFound(list))
        .catch(() => {});
    }, 250);
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [query, recipient]);

  const more = async () => {
    if (next === null) return;
    try {
      const page = await fetchPage(scope, next);
      setItems((all) => [...all, ...page.items]);
      setNext(page.nextBefore);
    } catch {
      setError(t.recognitionsLoadError);
    }
  };

  const send = async () => {
    if (!recipient) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/recognitions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientId: recipient.id, message: form.message, value: form.value || null, visibility: form.visibility }),
    });
    if (!res.ok) {
      const problem = await res.json().catch(() => ({}));
      setError(problem.error || t.recognitionsSendError);
      return;
    }
    setRecipient(null);
    setQuery("");
    setFound([]);
    setForm({ value: "", message: "", visibility: form.visibility });
    setNotice(t.recognitionsSent);
    setReload((n) => n + 1);
  };

  const remove = async (item: Item) => {
    if (!window.confirm(t.recognitionsDeleteConfirm)) return;
    const res = await fetch(`/api/recognitions/${item.id}`, { method: "DELETE" });
    if (!res.ok) return setError(t.recognitionsSendError);
    setItems((all) => all.filter((i) => i.id !== item.id));
  };

  const tabs: [Scope, string][] = [
    ["board", t.recognitionsTabBoard],
    ["received", t.recognitionsTabReceived],
    ["given", t.recognitionsTabGiven],
  ];

  return (
    <div className="space-y-6" data-testid="recognitions-view">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-panel p-4 dark:border-white/10" aria-label={t.recognitionsGive}>
        <h2 className="text-base font-bold text-slate-900">{t.recognitionsGive}</h2>
        <div>
          <label className="text-xs font-semibold text-slate-600" htmlFor="recognition-who">{t.recognitionsWho}</label>
          {recipient ? (
            <div className="mt-1 flex items-center gap-2">
              <span data-testid="recognition-recipient" className="rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">{recipient.name}</span>
              <button type="button" onClick={() => setRecipient(null)} className="text-xs font-semibold text-slate-500 underline">{t.oneToOneCancel}</button>
            </div>
          ) : (
            <>
              <input id="recognition-who" data-testid="recognition-search" className={`${inputClass} mt-1`} placeholder={t.recognitionsSearch} value={query} onChange={(e) => setQuery(e.target.value)} />
              {query.trim().length >= 2 && found.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {found.map((p) => (
                    <li key={p.id}>
                      <button type="button" data-testid={`recognition-pick-${p.id}`} onClick={() => setRecipient({ id: p.id, name: p.name })} className="rounded-full border border-slate-300 bg-panel px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-white/5">
                        {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <label className="block text-xs font-semibold text-slate-600">
          {t.recognitionsValue}
          <select data-testid="recognition-value" className={`${inputClass} mt-1`} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })}>
            <option value="">{t.recognitionsNoValue}</option>
            {RECOGNITION_VALUES.map((v) => (
              <option key={v} value={v}>{label[v]}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          {t.recognitionsMessage}
          <textarea data-testid="recognition-message" rows={3} maxLength={1000} className={`${inputClass} mt-1`} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </label>
        <fieldset className="space-y-1">
          <legend className="text-xs font-semibold text-slate-600">{t.recognitionsVisibility}</legend>
          {(["public", "restricted"] as const).map((v) => (
            <label key={v} className="flex items-center gap-2 text-sm text-slate-800">
              <input type="radio" name="recognition-visibility" data-testid={`recognition-visibility-${v}`} checked={form.visibility === v} onChange={() => setForm({ ...form, visibility: v })} />
              {v === "public" ? t.recognitionsPublic : t.recognitionsRestricted}
            </label>
          ))}
        </fieldset>
        <button type="button" data-testid="recognition-send" disabled={!recipient || !form.message.trim()} onClick={send} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
          {t.recognitionsSend}
        </button>
        {notice && <p role="status" data-testid="recognition-notice" className="text-xs font-semibold text-emerald-700">{notice}</p>}
      </section>

      {error && <p role="alert" data-testid="recognitions-error" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

      <div role="tablist" className="flex gap-1 border-b border-slate-200 dark:border-white/10">
        {tabs.map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={scope === id} data-testid={`recognitions-tab-${id}`} onClick={() => { setLoaded(false); setScope(id); }} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${scope === id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {text}
          </button>
        ))}
      </div>

      {loaded && items.length === 0 ? (
        <p className="text-sm text-slate-500" data-testid="recognitions-empty">{t.recognitionsEmpty}</p>
      ) : (
        <ul className="space-y-3" data-testid="recognitions-list">
          {items.map((r) => (
            <li key={r.id} data-testid={`recognition-${r.id}`} className="rounded-xl border border-slate-200 bg-panel p-4 dark:border-white/10">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-900">
                  <Award className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span className="font-bold">{r.giverName ?? "—"}</span>
                  <span className="text-slate-500">{t.recognitionsTo}</span>
                  <span className="font-bold">{r.recipientName}</span>
                  {r.value && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">{label[r.value] ?? r.value}</span>}
                  {r.visibility === "restricted" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" data-testid={`recognition-restricted-${r.id}`}>
                      <Lock className="h-3 w-3" aria-hidden="true" />{t.recognitionsRestrictedBadge}
                    </span>
                  )}
                </div>
                {r.canDelete && (
                  <button type="button" data-testid={`recognition-delete-${r.id}`} aria-label={t.recognitionsDelete} title={t.recognitionsDelete} onClick={() => remove(r)} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{r.message}</p>
              <div className="mt-2 text-xs text-slate-500">{new Date(r.createdAt).toLocaleDateString(locale)}</div>
            </li>
          ))}
        </ul>
      )}
      {next !== null && (
        <button type="button" data-testid="recognitions-more" onClick={more} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:hover:bg-white/5">
          {t.recognitionsMore}
        </button>
      )}
    </div>
  );
}
