"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { Department } from "@/types";
import type { KeyRole, TalentPerson } from "@/types/talent";
import { READINESS, type Readiness } from "@/lib/talent-rules";
import { boxLabel, readinessLabel, RISK_TONE, riskLabel } from "@/components/talent-labels";

/** Badge colors of how well a key role is covered by successors. */
const COVERAGE_TONE = {
  covered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  partial: "bg-amber-50 text-amber-700 border-amber-200",
  none: "bg-rose-50 text-rose-700 border-rose-200",
} as const;

/** Succession plans (optional feature, privileged roles): key roles, who holds them and who could take over. */
export default function TalentSuccessionView({
  people,
  departments,
  onRate,
}: {
  people: TalentPerson[];
  departments: Department[];
  onRate: (p: TalentPerson) => void;
}) {
  const { t } = useApp();
  const [roles, setRoles] = useState<KeyRole[] | null>(null);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", departmentId: "", incumbentId: "" });
  const [adding, setAdding] = useState<Record<number, { employeeId: string; readiness: Readiness }>>({});

  useEffect(() => {
    let current = true;
    fetch("/api/talent/roles")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (current && json) setRoles(json.roles);
      })
      .catch(() => {
        /* nothing to show */
      });
    return () => {
      current = false;
    };
  }, [reload]);

  const refresh = () => setReload((n) => n + 1);
  const call = async (url: string, method: string, body?: unknown): Promise<boolean> => {
    setMessage(null);
    try {
      const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      if (!res.ok) setMessage(t.talentError);
      return res.ok;
    } catch {
      setMessage(t.talentError);
      return false;
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const ok = await call("/api/talent/roles", "POST", {
      title: form.title,
      departmentId: form.departmentId || null,
      incumbentId: form.incumbentId || null,
    });
    if (ok) {
      setForm({ title: "", departmentId: "", incumbentId: "" });
      refresh();
    }
  };

  const input = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-gray-900";

  return (
    <div data-testid="talent-succession" className="space-y-4">
      <form onSubmit={create} className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-gray-800">
        <label className="min-w-44 flex-[2] text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t.talentRoleTitle}
          <input data-testid="role-title" value={form.title} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className={`${input} mt-1 w-full font-normal`} />
        </label>
        <label className="min-w-36 flex-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t.talentRoleDepartment}
          <select data-testid="role-department" value={form.departmentId} onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))} className={`${input} mt-1 w-full font-normal`}>
            <option value="">{t.talentNoDepartment}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-36 flex-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t.talentRoleIncumbent}
          <select data-testid="role-incumbent" value={form.incumbentId} onChange={(e) => setForm((f) => ({ ...f, incumbentId: e.target.value }))} className={`${input} mt-1 w-full font-normal`}>
            <option value="">{t.talentRoleVacant}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" data-testid="role-create" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700">
          {t.talentRoleCreate}
        </button>
      </form>
      {message && (
        <p role="status" data-testid="role-message" className="text-xs font-semibold text-rose-600">
          {message}
        </p>
      )}

      {roles && roles.length === 0 && <p className="text-sm text-slate-400">{t.talentRoleEmpty}</p>}

      {roles?.map((role) => {
        const named = new Set(role.successors.map((s) => s.person.id));
        const candidates = people.filter((p) => !named.has(p.id) && p.id !== role.incumbent?.id);
        const add = adding[role.id] ?? { employeeId: "", readiness: "1_2_years" as Readiness };
        const coverageLabel = role.coverage === "covered" ? t.talentCoverageCovered : role.coverage === "partial" ? t.talentCoveragePartial : t.talentCoverageNone;
        return (
          <section key={role.id} data-testid={`role-${role.id}`} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{role.title}</h3>
                <p className="text-xs text-slate-500">
                  {role.departmentName ?? t.talentNoDepartment} · {t.talentRoleIncumbent}:{" "}
                  {role.incumbent ? (
                    <button type="button" onClick={() => onRate(role.incumbent!)} className="font-semibold text-indigo-700 hover:underline">
                      {role.incumbent.name}
                    </button>
                  ) : (
                    <span>{t.talentRoleVacant}</span>
                  )}
                  {role.incumbent?.risk && (
                    <span className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold ${RISK_TONE[role.incumbent.risk]}`}>{riskLabel(t, role.incumbent.risk)}</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span data-testid={`role-${role.id}-coverage`} className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${COVERAGE_TONE[role.coverage]}`}>
                  {coverageLabel}
                </span>
                <button
                  type="button"
                  data-testid={`role-delete-${role.id}`}
                  onClick={async () => {
                    if (window.confirm(t.talentRoleDeleteConfirm) && (await call(`/api/talent/roles/${role.id}`, "DELETE"))) refresh();
                  }}
                  className="flex items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.talentDelete}
                </button>
              </div>
            </div>

            {role.incumbentAtRisk && (
              <p data-testid={`role-${role.id}-at-risk`} className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {t.talentRoleAtRisk}
              </p>
            )}

            <div>
              <h4 className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">{t.talentRoleSuccessors}</h4>
              {role.successors.length === 0 ? (
                <p className="text-xs text-slate-400">{t.talentRoleNoSuccessors}</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-white/10">
                  {role.successors.map((s) => (
                    <li key={s.person.id} data-testid={`role-${role.id}-successor-${s.person.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                      <button type="button" onClick={() => onRate(s.person)} className="min-w-0 text-left">
                        <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{s.person.name}</span>
                        <span className="block truncate text-[11px] text-slate-400">{s.person.title}</span>
                      </button>
                      <span className="flex flex-wrap items-center gap-2">
                        {s.person.box && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">{boxLabel(t, s.person.box)}</span>}
                        <select
                          aria-label={t.talentRoleSuccessors}
                          data-testid={`role-${role.id}-readiness-${s.person.id}`}
                          value={s.readiness}
                          onChange={async (e) => {
                            if (await call(`/api/talent/roles/${role.id}/successors`, "POST", { employeeId: s.person.id, readiness: e.target.value, notes: s.notes })) refresh();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-white/15 dark:bg-gray-900"
                        >
                          {READINESS.map((r) => (
                            <option key={r} value={r}>
                              {readinessLabel(t, r)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          data-testid={`role-${role.id}-remove-${s.person.id}`}
                          onClick={async () => {
                            if (await call(`/api/talent/roles/${role.id}/successors?employeeId=${s.person.id}`, "DELETE")) refresh();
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
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                data-testid={`role-${role.id}-select`}
                aria-label={t.talentRoleAddSuccessor}
                value={add.employeeId}
                onChange={(e) => setAdding((a) => ({ ...a, [role.id]: { ...add, employeeId: e.target.value } }))}
                className={`${input} min-w-48 py-1.5 text-xs`}
              >
                <option value="">{t.talentRoleAddSuccessor}</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                data-testid={`role-${role.id}-new-readiness`}
                aria-label={t.talentReadyNow}
                value={add.readiness}
                onChange={(e) => setAdding((a) => ({ ...a, [role.id]: { ...add, readiness: e.target.value as Readiness } }))}
                className={`${input} py-1.5 text-xs`}
              >
                {READINESS.map((r) => (
                  <option key={r} value={r}>
                    {readinessLabel(t, r)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid={`role-${role.id}-add`}
                disabled={!add.employeeId}
                onClick={async () => {
                  if (await call(`/api/talent/roles/${role.id}/successors`, "POST", { employeeId: Number(add.employeeId), readiness: add.readiness })) {
                    setAdding((a) => ({ ...a, [role.id]: { employeeId: "", readiness: add.readiness } }));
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
