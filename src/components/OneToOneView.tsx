"use client";

import React, { useCallback, useEffect, useState } from "react";
import { isPrivilegedRole } from "@/lib/roles";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatPlanDate } from "@/lib/dates";
import AiSummaryButton from "@/components/AiSummaryButton";

/** A person whose meetings can be opened (manager's report or search result). */
interface Person {
  id: number;
  name: string;
  title: string | null;
  departmentName?: string | null;
}
/**
 * A meeting as returned by the API; `privateNote` is the caller's own note and `canDelete` whether they may delete it.
 */
interface Meeting {
  id: number;
  heldOn: string;
  topic: string;
  notes: string | null;
  nextSteps: string | null;
  createdByName: string | null;
  privateNote: string | null;
  canDelete: boolean;
}
/** The meetings of one person and whether the caller may add or change them. */
interface MeetingsData {
  person: { id: number; name: string };
  meetings: Meeting[];
  canWrite: boolean;
}

/** Classes of the text fields of the page. */
const inputClass = "w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-hidden";
/** Today as YYYY-MM-DD (UTC), the default date of a new meeting. */
const today = () => new Date().toISOString().slice(0, 10);

/**
 * The 1:1 meetings: the person sees their own; a manager picks one of their reports; HR and administrators search anyone
 * (read only). Each meeting has shared notes, next steps and, for the two participants, a private note.
 */
export default function OneToOneView() {
  const { t, user, role, locale } = useApp();
  const myId = user?.id as number;
  const isPicker = role === "manager" || isPrivilegedRole(role);
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(isPicker ? null : myId);
  const [data, setData] = useState<MeetingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState({ heldOn: today(), topic: "", notes: "", nextSteps: "", privateNote: "" });

  useEffect(() => {
    if (!isPicker) return;
    let current = true;
    const handle = setTimeout(() => {
      fetch(`/api/one-to-one/people?q=${encodeURIComponent(query)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : []))
        .then((list) => current && setPeople(list))
        .catch(() => {});
    }, query ? 250 : 0);
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [isPicker, query]);

  const load = useCallback(async (id: number) => {
    const res = await fetch(`/api/one-to-one?employeeId=${id}`, { cache: "no-store" });
    if (!res.ok) throw new Error("load");
    setData(await res.json());
  }, []);

  useEffect(() => {
    if (selected === null) return;
    let current = true;
    fetch(`/api/one-to-one?employeeId=${selected}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((d) => current && setData(d))
      .catch(() => current && setError(t.oneToOneLoadError));
    return () => {
      current = false;
    };
  }, [selected, t]);

  const choose = (id: number) => {
    setData(null);
    setEditing(null);
    setError(null);
    setSelected(id);
  };

  const startNew = () => {
    setForm({ heldOn: today(), topic: "", notes: "", nextSteps: "", privateNote: "" });
    setEditing("new");
    setError(null);
  };
  const startEdit = (m: Meeting) => {
    setForm({ heldOn: m.heldOn, topic: m.topic, notes: m.notes ?? "", nextSteps: m.nextSteps ?? "", privateNote: m.privateNote ?? "" });
    setEditing(m.id);
    setError(null);
  };

  const save = async () => {
    if (selected === null) return;
    setError(null);
    const body = { heldOn: form.heldOn, topic: form.topic, notes: form.notes, nextSteps: form.nextSteps, privateNote: form.privateNote };
    const res = await fetch(editing === "new" ? "/api/one-to-one" : `/api/one-to-one/${editing}`, {
      method: editing === "new" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing === "new" ? { ...body, employeeId: selected } : body),
    });
    if (!res.ok) {
      const problem = await res.json().catch(() => ({}));
      setError(problem.error || t.oneToOneSaveError);
      return;
    }
    setEditing(null);
    await load(selected).catch(() => setError(t.oneToOneLoadError));
  };

  const remove = async (m: Meeting) => {
    if (!window.confirm(t.oneToOneDeleteConfirm) || selected === null) return;
    const res = await fetch(`/api/one-to-one/${m.id}`, { method: "DELETE" });
    if (!res.ok) return setError(t.oneToOneSaveError);
    await load(selected).catch(() => setError(t.oneToOneLoadError));
  };

  const editor = (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-panel p-4 dark:border-indigo-400/30" data-testid="one-to-one-form">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="text-xs font-semibold text-slate-600">
          {t.oneToOneDate}
          <input type="date" data-testid="one-to-one-date" className={`${inputClass} mt-1`} value={form.heldOn} onChange={(e) => setForm({ ...form, heldOn: e.target.value })} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          {t.oneToOneTopic}
          <input data-testid="one-to-one-topic" maxLength={200} className={`${inputClass} mt-1`} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
        </label>
      </div>
      <label className="block text-xs font-semibold text-slate-600">
        {t.oneToOneSharedNotes}
        <textarea data-testid="one-to-one-notes" rows={4} className={`${inputClass} mt-1`} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      </label>
      <label className="block text-xs font-semibold text-slate-600">
        {t.oneToOneNextSteps}
        <textarea data-testid="one-to-one-next" rows={2} className={`${inputClass} mt-1`} value={form.nextSteps} onChange={(e) => setForm({ ...form, nextSteps: e.target.value })} />
      </label>
      <label className="block text-xs font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden="true" />{t.oneToOnePrivateNote}</span>
        <textarea data-testid="one-to-one-private" rows={2} className={`${inputClass} mt-1`} value={form.privateNote} onChange={(e) => setForm({ ...form, privateNote: e.target.value })} />
        <span className="mt-1 block font-normal text-slate-500">{t.oneToOnePrivateHint}</span>
      </label>
      <div className="flex gap-2">
        <button type="button" data-testid="one-to-one-save" onClick={save} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700">{t.oneToOneSave}</button>
        <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:hover:bg-white/5">{t.oneToOneCancel}</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6" data-testid="one-to-one-view">
      {isPicker && (
        <section aria-label={t.oneToOnePickPerson} className="space-y-3">
          {isPrivilegedRole(role) && (
            <input data-testid="one-to-one-search" className={inputClass} placeholder={t.oneToOneSearch} aria-label={t.oneToOneSearch} value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
          {people.length === 0 ? (
            <p className="text-sm text-slate-500" data-testid="one-to-one-no-people">{t.oneToOneNoPeople}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {people.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    data-testid={`one-to-one-person-${p.id}`}
                    aria-pressed={selected === p.id}
                    onClick={() => choose(p.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${selected === p.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-panel text-slate-700 hover:bg-slate-50 dark:hover:bg-white/5"}`}
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {error && <p role="alert" data-testid="one-to-one-error" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

      {selected !== null && data && (
        <section className="space-y-4" data-testid="one-to-one-meetings">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">{selected === myId ? t.oneToOneTitle : `${t.oneToOneWith} ${data.person.name}`}</h2>
            {data.canWrite && editing === null && (
              <button type="button" data-testid="one-to-one-add" onClick={startNew} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700">
                <Plus className="h-4 w-4" aria-hidden="true" />{t.oneToOneAdd}
              </button>
            )}
          </div>
          {!data.canWrite && <p className="text-xs text-slate-500" data-testid="one-to-one-read-only">{t.oneToOneReadOnly}</p>}
          {editing === "new" && editor}
          {data.meetings.length === 0 && editing !== "new" ? (
            <p className="text-sm text-slate-500" data-testid="one-to-one-empty">{t.oneToOneEmpty}</p>
          ) : (
            <ul className="space-y-3">
              {data.meetings.map((m) =>
                editing === m.id ? (
                  <li key={m.id}>{editor}</li>
                ) : (
                  <li key={m.id} data-testid={`one-to-one-meeting-${m.id}`} className="rounded-xl border border-slate-200 bg-panel p-4 dark:border-white/10">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-500">{formatPlanDate(m.heldOn, locale)}</div>
                        <h3 className="text-base font-bold text-slate-900">{m.topic}</h3>
                      </div>
                      {data.canWrite && (
                        <div className="flex gap-1">
                          <button type="button" data-testid={`one-to-one-edit-${m.id}`} aria-label={t.oneToOneEdit} title={t.oneToOneEdit} onClick={() => startEdit(m)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                          {m.canDelete && <button type="button" data-testid={`one-to-one-delete-${m.id}`} aria-label={t.oneToOneDelete} title={t.oneToOneDelete} onClick={() => remove(m)} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
                        </div>
                      )}
                      {!data.canWrite && m.canDelete && (
                        <button type="button" data-testid={`one-to-one-delete-${m.id}`} aria-label={t.oneToOneDelete} title={t.oneToOneDelete} onClick={() => remove(m)} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                      )}
                    </div>
                    {m.notes && (
                      <div className="mt-3">
                        <div className="text-xs font-semibold text-slate-500">{t.oneToOneSharedNotes}</div>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800" data-testid={`one-to-one-notes-${m.id}`}>{m.notes}</p>
                      </div>
                    )}
                    {m.nextSteps && (
                      <div className="mt-3">
                        <div className="text-xs font-semibold text-slate-500">{t.oneToOneNextSteps}</div>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{m.nextSteps}</p>
                      </div>
                    )}
                    {m.privateNote && (
                      <div className="mt-3 rounded-lg bg-amber-50 p-3 dark:bg-amber-500/10" data-testid={`one-to-one-private-${m.id}`}>
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300"><Lock className="h-3 w-3" aria-hidden="true" />{t.oneToOnePrivateNote}</div>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{m.privateNote}</p>
                      </div>
                    )}
                    {(m.notes || m.nextSteps) && <AiSummaryButton kind="meeting" subjectId={m.id} className="mt-3" />}
                    {m.createdByName && <div className="mt-3 text-xs text-slate-500">{t.oneToOneWrittenBy} {m.createdByName}</div>}
                  </li>
                )
              )}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
