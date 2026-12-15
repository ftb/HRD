"use client";

import { useEffect, useState } from "react";
import { Trash2, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { TalentPerson, TalentPool } from "@/types/talent";
import { boxLabel, RISK_TONE, riskLabel } from "@/components/talent-labels";

/** Talent pools (optional feature, HR and administrators): named groups of people, with their 9-box position and risk. */
export default function TalentPoolsView({ people, onRate }: { people: TalentPerson[]; onRate: (p: TalentPerson) => void }) {
  const { t } = useApp();
  const [pools, setPools] = useState<TalentPool[] | null>(null);
  const [reload, setReload] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [adding, setAdding] = useState<Record<number, string>>({});

  useEffect(() => {
    let current = true;
    fetch("/api/talent/pools")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (current && json) setPools(json.pools);
      })
      .catch(() => {
        /* nothing to show */
      });
    return () => {
      current = false;
    };
  }, [reload]);

  const refresh = () => setReload((n) => n + 1);
  const call = async (url: string, method: string, body?: unknown): Promise<Response | null> => {
    setMessage(null);
    try {
      const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMessage(data.code === "name_taken" ? t.talentPoolNameTaken : t.talentError);
        return null;
      }
      return res;
    } catch {
      setMessage(t.talentError);
      return null;
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await call("/api/talent/pools", "POST", { name, description })) {
      setName("");
      setDescription("");
      refresh();
    }
  };

  const input = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-gray-900";

  return (
    <div data-testid="talent-pools" className="space-y-4">
      <form onSubmit={create} className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-gray-800">
        <label className="min-w-40 flex-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t.talentPoolName}
          <input data-testid="pool-name" value={name} maxLength={150} onChange={(e) => setName(e.target.value)} className={`${input} mt-1 w-full font-normal`} />
        </label>
        <label className="min-w-40 flex-[2] text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t.talentPoolDesc}
          <input data-testid="pool-description" value={description} onChange={(e) => setDescription(e.target.value)} className={`${input} mt-1 w-full font-normal`} />
        </label>
        <button type="submit" data-testid="pool-create" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700">
          {t.talentPoolCreate}
        </button>
      </form>
      {message && (
        <p role="status" data-testid="pool-message" className="text-xs font-semibold text-rose-600">
          {message}
        </p>
      )}

      {pools && pools.length === 0 && <p className="text-sm text-slate-400">{t.talentPoolEmpty}</p>}

      {pools?.map((pool) => {
        const inPool = new Set(pool.members.map((m) => m.id));
        const candidates = people.filter((p) => !inPool.has(p.id));
        return (
          <section key={pool.id} data-testid={`pool-${pool.id}`} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                    {pool.name} <span className="font-normal text-slate-400">· {pool.members.length} {t.talentPoolMembers}</span>
                  </h3>
                  {pool.description && <p className="text-xs text-slate-500">{pool.description}</p>}
                </div>
              </div>
              <button
                type="button"
                data-testid={`pool-delete-${pool.id}`}
                onClick={async () => {
                  if (window.confirm(t.talentPoolDeleteConfirm) && (await call(`/api/talent/pools/${pool.id}`, "DELETE"))) refresh();
                }}
                className="flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.talentDelete}
              </button>
            </div>

            {pool.members.length === 0 ? (
              <p className="text-xs text-slate-400">{t.talentPoolNoMembers}</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/10">
                {pool.members.map((m) => (
                  <li key={m.id} data-testid={`pool-${pool.id}-member-${m.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                    <button type="button" onClick={() => onRate(m)} className="min-w-0 text-left">
                      <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{m.name}</span>
                      <span className="block truncate text-[11px] text-slate-400">{m.title}</span>
                    </button>
                    <span className="flex flex-wrap items-center gap-2">
                      {m.box && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">{boxLabel(t, m.box)}</span>}
                      {m.risk && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${RISK_TONE[m.risk]}`}>{riskLabel(t, m.risk)}</span>}
                      <button
                        type="button"
                        data-testid={`pool-${pool.id}-remove-${m.id}`}
                        onClick={async () => {
                          if (await call(`/api/talent/pools/${pool.id}/members?employeeId=${m.id}`, "DELETE")) refresh();
                        }}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        {t.talentRemove}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <select
                data-testid={`pool-${pool.id}-select`}
                aria-label={t.talentPoolAddPerson}
                value={adding[pool.id] ?? ""}
                onChange={(e) => setAdding((a) => ({ ...a, [pool.id]: e.target.value }))}
                className={`${input} min-w-48 py-1.5 text-xs`}
              >
                <option value="">{t.talentPoolAddPerson}</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid={`pool-${pool.id}-add`}
                disabled={!adding[pool.id]}
                onClick={async () => {
                  if (await call(`/api/talent/pools/${pool.id}/members`, "POST", { employeeId: Number(adding[pool.id]) })) {
                    setAdding((a) => ({ ...a, [pool.id]: "" }));
                    refresh();
                  }
                }}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                {t.talentPoolAdd}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
