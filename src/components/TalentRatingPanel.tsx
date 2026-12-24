"use client";

import { useEffect, useState } from "react";
import { Download, Gauge } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { boxOf, parseLevel, riskLevel, type Level } from "@/lib/talent-rules";
import type { TalentPerson } from "@/types/talent";
import { boxLabel } from "@/components/talent-labels";

/** The rating form: every field as text (select values), empty meaning "not set". */
type Form = { performance: string; potential: string; flightRisk: string; lossImpact: string; notes: string };
/** A form with nothing set. */
const EMPTY: Form = { performance: "", potential: "", flightRisk: "", lossImpact: "", notes: "" };

/** The form values of a person's current ratings (empty when they have none). */
function formOf(person: TalentPerson | null): Form {
  const r = person?.ratings;
  return r
    ? {
        performance: r.performance ? String(r.performance) : "",
        potential: r.potential ? String(r.potential) : "",
        flightRisk: r.flightRisk ? String(r.flightRisk) : "",
        lossImpact: r.lossImpact ? String(r.lossImpact) : "",
        notes: r.notes ?? "",
      }
    : EMPTY;
}

/**
 * Talent rating of one person: performance and potential (9-box), risk of leaving and impact of the loss, notes.
 * Next to the values it shows the attached potential assessment document, to rate with it in front. The parent gives
 * the panel a key per person; the server decides who may rate (HR, administrators, the person's manager).
 */
export default function TalentRatingPanel({ employeeId, onChanged }: { employeeId: number; onChanged?: () => void }) {
  const { t, locale } = useApp();
  const [person, setPerson] = useState<TalentPerson | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const url = `/api/employees/${employeeId}/talent`;

  useEffect(() => {
    let current = true;
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!current || !data) return;
        setPerson(data.person ?? null);
        setForm(formOf(data.person ?? null));
      })
      .catch(() => {
        /* the panel stays empty */
      })
      .finally(() => {
        if (current) setLoaded(true);
      });
    return () => {
      current = false;
    };
  }, [url]);

  const levels = {
    performance: parseLevel(form.performance),
    potential: parseLevel(form.potential),
    flightRisk: parseLevel(form.flightRisk),
    lossImpact: parseLevel(form.lossImpact),
  };
  const box = boxOf(levels);
  const risk = riskLevel(levels);

  const save = async () => {
    if (Object.values(form).every((v) => v.trim() === "")) return setMessage({ text: t.talentEmptyRating, ok: false });
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, notes: form.notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPerson(data.person);
        setMessage({ text: t.talentSaved, ok: true });
        onChanged?.();
      } else {
        setMessage({ text: res.status === 400 && data.code === "empty" ? t.talentEmptyRating : t.talentError, ok: false });
      }
    } catch {
      setMessage({ text: t.talentError, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!window.confirm(t.talentClearConfirm)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, { method: "DELETE" });
      if (res.ok) {
        setForm(EMPTY);
        setPerson((p) => (p ? { ...p, ratings: null, box: null, risk: null } : p));
        setMessage({ text: t.talentCleared, ok: true });
        onChanged?.();
      } else {
        setMessage({ text: t.talentError, ok: false });
      }
    } catch {
      setMessage({ text: t.talentError, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const levelLabel = (l: Level) => (l === 1 ? t.talentLow : l === 2 ? t.talentMedium : t.talentHigh);
  const select = (name: "performance" | "potential" | "flightRisk" | "lossImpact", label: string) => (
    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
      {label}
      <select
        data-testid={`talent-${name}`}
        value={form[name]}
        disabled={busy}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 dark:border-white/15 dark:bg-gray-900 dark:text-slate-100"
      >
        <option value="">{t.talentNotSet}</option>
        {([1, 2, 3] as Level[]).map((l) => (
          <option key={l} value={l}>
            {levelLabel(l)}
          </option>
        ))}
      </select>
    </label>
  );

  const button = "px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

  return (
    <section data-testid="talent-panel" className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4 print:hidden">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
          <Gauge className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-slate-900 text-sm">{t.talentPanelTitle}</h3>
          <p className="text-[11px] text-slate-400">{t.talentPanelDesc}</p>
        </div>
      </div>

      {loaded && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 dark:border-white/10 px-4 py-3 text-xs">
            {person?.hasPotentialFile ? (
              <>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{t.talentDocument}</span>
                <a
                  href={`/api/employees/${employeeId}/potential-assessment`}
                  download
                  data-testid="talent-document-link"
                  className={`${button} flex items-center gap-1.5 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300`}
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.talentDocumentOpen}
                </a>
              </>
            ) : (
              <span data-testid="talent-document-none" className="text-slate-400">
                {t.talentDocumentNone}
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {select("performance", t.talentPerformance)}
            {select("potential", t.talentPotential)}
            {select("flightRisk", t.talentFlightRisk)}
            {select("lossImpact", t.talentLossImpact)}
          </div>

          <p data-testid="talent-position" className="text-xs text-slate-500">
            {box ? (
              <>
                {t.talentPosition}: <strong className="text-slate-800 dark:text-slate-100">{boxLabel(t, box)}</strong>
              </>
            ) : (
              t.talentNotInBox
            )}
            {risk && (
              <span className="ml-2 font-semibold">
                · {risk === "high" ? t.talentRiskHigh : risk === "medium" ? t.talentRiskMedium : t.talentRiskLow}
              </span>
            )}
          </p>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            {t.talentNotes}
            <textarea
              data-testid="talent-notes"
              rows={2}
              maxLength={2000}
              value={form.notes}
              disabled={busy}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 dark:border-white/15 dark:bg-gray-900 dark:text-slate-100"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              data-testid="talent-save"
              onClick={save}
              className={`${button} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`}
            >
              {t.talentSave}
            </button>
            {person?.ratings && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  data-testid="talent-clear"
                  onClick={clear}
                  className={`${button} border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-400/30 dark:text-rose-300 dark:hover:bg-rose-500/10`}
                >
                  {t.talentClear}
                </button>
                <span className="text-[11px] text-slate-400">
                  {t.talentUpdatedOn} {new Date(person.ratings.updatedAt).toLocaleDateString(locale)}
                </span>
              </>
            )}
          </div>
        </>
      )}

      {message && (
        <p
          role="status"
          data-testid="talent-message"
          className={`text-xs font-semibold ${message.ok ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300"}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
