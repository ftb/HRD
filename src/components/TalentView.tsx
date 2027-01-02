"use client";

import { DialogPanel } from "@/components/DialogPanel";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { Department } from "@/types";
import type { TalentFeaturesState, TalentPerson } from "@/types/talent";
import { BOX_ROWS, compareRisk, LEVELS, type BoxKey, type Level } from "@/lib/talent-rules";
import TalentRatingPanel from "@/components/TalentRatingPanel";
import AiSummaryButton from "@/components/AiSummaryButton";
import TalentPoolsView from "@/components/TalentPoolsView";
import TalentSuccessionView from "@/components/TalentSuccessionView";
import { boxLabel, levelLabel, RISK_TONE, riskLabel } from "@/components/talent-labels";

/** The tabs of the talent area (pools and succession exist only when their feature is switched on). */
type SubTab = "ninebox" | "risk" | "pools" | "succession";

/** Background and border of each box of the 9-box grid. */
const BOX_TONE: Record<BoxKey, string> = {
  "33": "bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-400/30",
  "32": "bg-emerald-50/60 border-emerald-100 dark:bg-emerald-500/5 dark:border-emerald-400/20",
  "23": "bg-emerald-50/60 border-emerald-100 dark:bg-emerald-500/5 dark:border-emerald-400/20",
  "31": "bg-sky-50 border-sky-100 dark:bg-sky-500/5 dark:border-sky-400/20",
  "22": "bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/10",
  "13": "bg-sky-50 border-sky-100 dark:bg-sky-500/5 dark:border-sky-400/20",
  "21": "bg-amber-50 border-amber-100 dark:bg-amber-500/5 dark:border-amber-400/20",
  "12": "bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/10",
  "11": "bg-rose-50 border-rose-100 dark:bg-rose-500/5 dark:border-rose-400/20",
};

/** A person as a clickable chip (name, title and, optionally, flight risk) that opens their rating. */
function PersonChip({ person, onOpen, showRisk = true }: { person: TalentPerson; onOpen: (p: TalentPerson) => void; showRisk?: boolean }) {
  const { t } = useApp();
  return (
    <button
      type="button"
      data-testid={`talent-person-${person.id}`}
      onClick={() => onOpen(person)}
      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs shadow-xs transition hover:border-indigo-300 dark:border-white/10 dark:bg-gray-800"
    >
      <span className="min-w-0">
        <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{person.name}</span>
        <span className="block truncate text-[11px] text-slate-400">{person.title}</span>
      </span>
      {showRisk && person.risk && (
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${RISK_TONE[person.risk]}`}>{riskLabel(t, person.risk)}</span>
      )}
    </button>
  );
}

/** Dialog with the rating panel of one person; `onChanged` runs after a save so the view reloads. */
function RatingDialog({ person, onClose, onChanged }: { person: TalentPerson; onClose: () => void; onChanged: () => void }) {
  const { t } = useApp();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4" onClick={onClose}>
      <DialogPanel
        onClose={onClose}
        labelledBy="dlg-rating-title"
        data-testid="talent-dialog"
        className="w-full max-w-lg space-y-3 rounded-3xl bg-slate-50 p-5 dark:bg-gray-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="dlg-rating-title" className="truncate text-base font-bold text-slate-900 dark:text-slate-100">{person.name}</h3>
            <p className="truncate text-xs text-slate-500">
              {person.title}
              {person.departmentName ? ` · ${person.departmentName}` : ""}
            </p>
          </div>
          <button
            type="button"
            data-testid="talent-dialog-close"
            aria-label={t.excelClose}
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <AiSummaryButton kind="path" subjectId={person.id} className="mb-3" />
        <TalentRatingPanel key={person.id} employeeId={person.id} onChanged={onChanged} />
      </DialogPanel>
    </div>
  );
}

/** The people of one 9-box quadrant, each a link to the person's dialog. Closing the dialog returns to this list. */
function BoxMembersDialog({ boxKey, members, onClose, onOpen }: { boxKey: BoxKey; members: TalentPerson[]; onClose: () => void; onOpen: (p: TalentPerson) => void }) {
  const { t } = useApp();
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4" onClick={onClose}>
      <DialogPanel
        onClose={onClose}
        labelledBy="dlg-ninebox-title"
        data-testid="ninebox-members-dialog"
        className="flex max-h-[85vh] w-full max-w-md flex-col gap-3 rounded-3xl bg-slate-50 p-5 dark:bg-gray-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="dlg-ninebox-title" className="text-base font-bold text-slate-900 dark:text-slate-100">{boxLabel(t, boxKey)}</h3>
            <p className="text-xs text-slate-500">{t.talentBoxPeople.replace("{n}", String(members.length))}</p>
          </div>
          <button
            type="button"
            data-testid="ninebox-members-close"
            aria-label={t.excelClose}
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-1.5 overflow-y-auto">
          {members.map((m) => (
            <PersonChip key={m.id} person={m} onOpen={onOpen} />
          ))}
        </div>
      </DialogPanel>
    </div>
  );
}

/**
 * The talent area (HR, HR Development, administrators and managers for their team): 9-box grid, flight risk list, talent pools
 * and succession, with an optional department filter. Reads /api/talent, which decides who is in scope and which parts are on.
 */
export default function TalentView({ departments }: { departments: Department[] }) {
  const { t } = useApp();
  const [data, setData] = useState<{ scope: "all" | "team"; features: TalentFeaturesState; people: TalentPerson[] } | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [sub, setSub] = useState<SubTab>("ninebox");
  const [department, setDepartment] = useState("");
  const [editing, setEditing] = useState<TalentPerson | null>(null);
  const [openBox, setOpenBox] = useState<BoxKey | null>(null);

  useEffect(() => {
    let current = true;
    fetch("/api/talent")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((json) => {
        if (current) {
          setData(json);
          setError(false);
        }
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [reload]);

  if (error) return <p className="py-16 text-center text-sm text-rose-600">{t.talentLoadError}</p>;
  if (!data) return <p className="py-16 text-center text-sm text-slate-500">{t.talentLoading}</p>;

  const available: SubTab[] = ["ninebox", "risk", ...(data.features.pools ? (["pools"] as const) : []), ...(data.features.succession ? (["succession"] as const) : [])];
  const active: SubTab = available.includes(sub) ? sub : "ninebox";
  const tabLabel: Record<SubTab, string> = { ninebox: t.talentNineBoxTab, risk: t.talentRiskTab, pools: t.talentPoolsTab, succession: t.talentSuccessionTab };

  const people = data.people.filter((p) => !department || String(p.departmentId) === department);
  const inBox = (key: BoxKey) => people.filter((p) => p.box === key);
  const unrated = people.filter((p) => p.box === null);
  const atRisk = people.filter((p) => p.ratings?.flightRisk).sort((a, b) => compareRisk(a.ratings as never, b.ratings as never));
  const refresh = () => setReload((n) => n + 1);

  return (
    <div data-testid="talent-view" className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.talentTitle}</h2>
        <p className="text-sm text-slate-500">{data.scope === "team" ? t.talentTeamScope : t.talentSubtitle}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
          {available.map((id) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={active === id}
              data-testid={`talent-subtab-${id}`}
              onClick={() => setSub(id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                active === id ? "bg-white text-indigo-700 shadow-xs dark:bg-gray-800 dark:text-indigo-300" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {tabLabel[id]}
            </button>
          ))}
        </div>
        {(active === "ninebox" || active === "risk") && (
          <select
            data-testid="talent-department-filter"
            aria-label={t.talentRoleDepartment}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-gray-900"
          >
            <option value="">{t.talentAllDepartments}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {active === "ninebox" && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <div className="flex w-5 shrink-0 items-center justify-center">
              <span className="-rotate-90 whitespace-nowrap text-[11px] font-bold text-slate-400">{t.talentAxisPotential}</span>
            </div>
            <div className="grid flex-1 grid-cols-3 gap-2" data-testid="ninebox-grid">
              {BOX_ROWS.flatMap((p) =>
                LEVELS.map((f) => {
                  const key = `${p}${f}` as BoxKey;
                  const members = inBox(key);
                  return (
                    <div key={key} data-testid={`ninebox-${key}`} className={`flex min-h-28 flex-col justify-between gap-2 rounded-2xl border p-2.5 ${BOX_TONE[key]}`}>
                      <p className="text-[11px] font-bold leading-tight text-slate-600 dark:text-slate-300">{boxLabel(t, key)}</p>
                      {members.length > 0 ? (
                        <button
                          type="button"
                          data-testid={`ninebox-count-${key}`}
                          aria-label={t.talentBoxShow.replace("{box}", boxLabel(t, key))}
                          onClick={() => setOpenBox(key)}
                          className="self-end rounded-xl bg-white px-3 py-1 text-2xl font-extrabold leading-none text-indigo-700 shadow-xs ring-1 ring-slate-200 transition hover:bg-indigo-50 hover:ring-indigo-300 dark:bg-gray-800 dark:text-indigo-300 dark:ring-white/10 dark:hover:bg-gray-700"
                        >
                          {members.length}
                        </button>
                      ) : (
                        <span data-testid={`ninebox-count-${key}`} className="self-end px-3 py-1 text-2xl font-extrabold leading-none text-slate-300 dark:text-slate-600">
                          0
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
          <p className="text-center text-[11px] font-bold text-slate-400">{t.talentAxisPerformance}</p>

          <section data-testid="talent-unrated" className="space-y-2 rounded-2xl border border-dashed border-slate-300 p-3 dark:border-white/15">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {t.talentToAssess} <span className="font-normal text-slate-400">({unrated.length})</span>
            </h3>
            {unrated.length === 0 ? (
              <p className="text-xs text-slate-400">{t.talentNobody}</p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {unrated.map((m) => (
                  <PersonChip key={m.id} person={m} onOpen={setEditing} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {active === "risk" && (
        <section data-testid="talent-risk-list" className="space-y-2">
          <p className="text-xs text-slate-500">{t.talentRiskIntro}</p>
          {atRisk.length === 0 ? (
            <p className="text-sm text-slate-400">{t.talentRiskEmpty}</p>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-gray-800">
              {atRisk.map((p) => (
                <li key={p.id} data-testid={`risk-row-${p.id}`}>
                  <button type="button" onClick={() => setEditing(p)} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-white/5">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{p.name}</span>
                      <span className="block truncate text-[11px] text-slate-400">
                        {p.title}
                        {p.departmentName ? ` · ${p.departmentName}` : ""}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>
                        {t.talentFlightRisk}: <strong>{levelLabel(t, p.ratings?.flightRisk ?? null)}</strong>
                      </span>
                      <span>
                        {t.talentLossImpact}: <strong>{levelLabel(t, p.ratings?.lossImpact ?? null)}</strong>
                      </span>
                      {p.box && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold dark:bg-white/10">{boxLabel(t, p.box)}</span>}
                      {p.risk && <span className={`rounded-full border px-2 py-0.5 font-bold ${RISK_TONE[p.risk]}`}>{riskLabel(t, p.risk)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {active === "pools" && <TalentPoolsView people={data.people} onRate={setEditing} />}
      {active === "succession" && <TalentSuccessionView people={data.people} departments={departments} onRate={setEditing} />}

      {openBox && (
        <BoxMembersDialog boxKey={openBox} members={inBox(openBox)} onClose={() => setOpenBox(null)} onOpen={setEditing} />
      )}

      {editing && (
        <RatingDialog
          person={editing}
          onClose={() => setEditing(null)}
          onChanged={() => {
            refresh();
          }}
        />
      )}
    </div>
  );
}

export type { Level };
