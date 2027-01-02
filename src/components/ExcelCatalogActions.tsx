"use client";

import { DialogPanel } from "@/components/DialogPanel";
import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The catalog that is exported or imported. */
type Kind = "competencies" | "courses";

/** What the import will do with one row of the file. */
interface PreviewItem {
  row: number;
  action: "create" | "update" | "unchanged";
  label: string;
}
/** A problem found in the file: the row, the column when it is about one, an error code and optional detail. */
interface Issue {
  row: number;
  column?: string;
  code: string;
  detail?: string;
}
/**
 * The answer of the import check (dry run): totals, the rows (possibly cut), the problems and whether the import can go ahead.
 */
interface Preview {
  summary: { create: number; update: number; unchanged: number; total: number };
  items: PreviewItem[];
  itemsTruncated: boolean;
  errors: Issue[];
  errorCount: number;
  canImport: boolean;
}

/** Where the import dialog is: waiting for a file, checking it, showing the preview, or applying it. */
type Phase = "idle" | "checking" | "preview" | "applying";

/** Replaces `{name}` placeholders in a translated text with the given values. */
const fill = (text: string, values: Record<string, string | number | undefined>) =>
  text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));

/** Classes shared by the buttons of the toolbar. */
const BUTTON =
  "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white dark:bg-gray-800 text-slate-700 hover:bg-slate-50 transition cursor-pointer";

/** Export and import of a catalog (competencies or courses) as an Excel file. Administrators and HR only. */
export default function ExcelCatalogActions({ kind, onImported }: { kind: Kind; onImported: (message: string) => void }) {
  const { t, locale } = useApp();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const close = () => {
    if (phase === "applying") return;
    setOpen(false);
    setPhase("idle");
    setFile(null);
    setPreview(null);
    setFailure(null);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "applying") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase]);

  const upload = async (chosen: File, apply: boolean) => {
    const form = new FormData();
    form.set("file", chosen);
    const res = await fetch(`/api/${kind}/import${apply ? "?apply=1" : ""}`, { method: "POST", body: form });
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    return { res, body };
  };

  const topLevelError = (status: number, error?: string) => {
    if (error === "invalid_file" || error === "file_required") return t.excelErrFile;
    if (error === "file_too_large" || status === 413) return t.excelErrSize;
    return t.excelErrGeneric;
  };

  const choose = async (chosen: File | null) => {
    setFile(chosen);
    setPreview(null);
    setFailure(null);
    if (!chosen) return;
    setPhase("checking");
    try {
      const { res, body } = await upload(chosen, false);
      if (!res.ok) {
        setFailure(topLevelError(res.status, body?.error));
        setPhase("idle");
        return;
      }
      setPreview(body as Preview);
      setPhase("preview");
    } catch {
      setFailure(t.excelErrGeneric);
      setPhase("idle");
    }
  };

  const apply = async () => {
    if (!file) return;
    setPhase("applying");
    try {
      const { res, body } = await upload(file, true);
      if (res.status === 422) {
        // The data changed since the preview, or the file has problems: show them again.
        setPreview({ ...(preview as Preview), errors: body.errors ?? [], errorCount: body.errorCount ?? 0, summary: body.summary ?? preview!.summary, canImport: false });
        setPhase("preview");
        return;
      }
      if (!res.ok) {
        setFailure(topLevelError(res.status, body?.error));
        setPhase("preview");
        return;
      }
      const message = fill(t.excelDone, { created: body.summary.create, updated: body.summary.update });
      setOpen(false);
      setPhase("idle");
      setFile(null);
      setPreview(null);
      onImported(message);
    } catch {
      setFailure(t.excelErrGeneric);
      setPhase("preview");
    }
  };

  const message = (issue: Issue) => {
    const map: Record<string, string> = {
      required: t.excelErrRequired,
      invalid_number: t.excelErrNumber,
      invalid_option: t.excelErrOption,
      invalid_url: t.excelErrUrl,
      too_long: t.excelErrTooLong,
      duplicate_in_file: t.excelErrDuplicate,
      ambiguous_match: t.excelErrAmbiguous,
      missing_column: t.excelErrMissingColumn,
      no_rows: t.excelErrNoRows,
      too_many_rows: t.excelErrTooMany,
    };
    return fill(map[issue.code] ?? t.excelErrGeneric, { detail: issue.detail });
  };

  const title = kind === "competencies" ? t.excelDialogCompetencies : t.excelDialogCourses;
  const changes = preview?.items.filter((i) => i.action !== "unchanged") ?? [];
  const busy = phase === "checking" || phase === "applying";

  return (
    <>
      <a href={`/api/${kind}/export?lang=${locale}`} download className={BUTTON} data-testid="excel-export">
        <Download className="w-4 h-4" /> {t.excelExport}
      </a>
      <button type="button" onClick={() => setOpen(true)} className={BUTTON} data-testid="excel-import">
        <Upload className="w-4 h-4" /> {t.excelImport}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs">
          <DialogPanel
            onClose={close}
            labelledBy="excel-import-title"
            data-testid="excel-import-dialog"
            className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-start justify-between gap-3 p-6 pb-3">
              <div>
                <h3 id="excel-import-title" className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" /> {title}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{t.excelIntro}</p>
              </div>
              <button type="button" onClick={close} disabled={phase === "applying"} aria-label={t.excelClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer disabled:cursor-not-allowed">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pb-2 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={input}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  data-testid="excel-import-file"
                  aria-label={t.excelPickFile}
                  disabled={busy}
                  onChange={(e) => choose(e.target.files?.[0] ?? null)}
                  className="block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 dark:file:bg-indigo-500/15 dark:file:text-indigo-300 hover:file:bg-indigo-100 file:cursor-pointer cursor-pointer"
                />
                <a href={`/api/${kind}/export?template=1&lang=${locale}`} download className="text-xs font-semibold text-indigo-600 hover:underline" data-testid="excel-template">
                  {t.excelTemplate}
                </a>
              </div>

              {busy && (
                <p className="flex items-center gap-2 text-xs text-slate-500" role="status">
                  <Loader2 className="w-4 h-4 animate-spin" /> {phase === "checking" ? t.excelChecking : t.excelApplying}
                </p>
              )}

              {failure && (
                <p role="alert" data-testid="excel-import-failure" className="flex items-center gap-2 text-xs font-semibold text-red-700 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-400/30 rounded-xl px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {failure}
                </p>
              )}

              {preview && (
                <div className="space-y-3">
                  <dl data-testid="excel-import-summary" className="grid grid-cols-3 gap-2 text-center">
                    {(
                      [
                        [t.excelNew, preview.summary.create, "create"],
                        [t.excelUpdated, preview.summary.update, "update"],
                        [t.excelUnchanged, preview.summary.unchanged, "unchanged"],
                      ] as const
                    ).map(([label, count, key]) => (
                      <div key={key} className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                        <dt className="text-[11px] font-medium text-slate-500">{label}</dt>
                        <dd data-testid={`excel-count-${key}`} className="text-lg font-bold text-slate-900">
                          {count}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {preview.errorCount > 0 && (
                    <div data-testid="excel-import-errors" className="rounded-xl border border-red-200 dark:border-red-400/30 bg-red-50 dark:bg-red-500/10 p-3">
                      <p className="flex items-center gap-2 text-xs font-bold text-red-700">
                        <AlertTriangle className="w-4 h-4" /> {t.excelProblems}
                      </p>
                      <ul className="mt-2 space-y-1 text-xs text-red-800 max-h-48 overflow-y-auto">
                        {preview.errors.map((issue, i) => (
                          <li key={i}>
                            {issue.row > 0 && (
                              <span className="font-semibold">
                                {t.excelRow} {issue.row}
                                {issue.column ? ` · ${t.excelColumn} “${issue.column}”` : ""}:{" "}
                              </span>
                            )}
                            {message(issue)}
                          </li>
                        ))}
                        {preview.errorCount > preview.errors.length && <li>{fill(t.excelMore, { n: preview.errorCount - preview.errors.length })}</li>}
                      </ul>
                    </div>
                  )}

                  {preview.errorCount === 0 && changes.length === 0 && (
                    <p className="flex items-center gap-2 text-xs text-slate-600" data-testid="excel-import-nothing">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {t.excelNothing}
                    </p>
                  )}

                  {changes.length > 0 && (
                    <ul data-testid="excel-import-items" className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs max-h-56 overflow-y-auto">
                      {changes.map((item) => (
                        <li key={item.row} className="flex items-center gap-3 px-3 py-2">
                          <span className="w-14 shrink-0 text-slate-400">
                            {t.excelRow} {item.row}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              item.action === "create" ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {item.action === "create" ? t.excelNew : t.excelUpdated}
                          </span>
                          <span className="min-w-0 truncate text-slate-800">{item.label}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 p-6 pt-4">
              <button type="button" onClick={close} disabled={phase === "applying"} className={BUTTON} data-testid="excel-import-close">
                {t.excelClose}
              </button>
              <button
                type="button"
                onClick={apply}
                disabled={!preview?.canImport || phase !== "preview"}
                data-testid="excel-import-confirm"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload className="w-4 h-4" /> {t.excelConfirm}
              </button>
            </div>
          </DialogPanel>
        </div>
      )}
    </>
  );
}
