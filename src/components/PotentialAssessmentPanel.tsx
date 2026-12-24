"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileText, Paperclip, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { ASSESSMENT_ACCEPT, MAX_ASSESSMENT_BYTES } from "@/lib/potential-assessment";

/** The attached file as the API describes it (not its content). */
type FileInfo = { fileName: string; size: number; uploadedAt: string };

/** File size for people: "340 KB", or "1.2 MB" from one megabyte. */
function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * The potential assessment of one person: shows the attached PDF or Word document, lets the allowed people
 * attach, replace or remove it. The server checks everything again (who, size, real type of the file).
 */
export default function PotentialAssessmentPanel({ employeeId, canEdit }: { employeeId: number; canEdit: boolean }) {
  const { t, locale } = useApp();
  const [file, setFile] = useState<FileInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const url = `/api/employees/${employeeId}/potential-assessment`;

  // The parent gives the panel a key per person, so a different person always starts from a clean panel.
  useEffect(() => {
    let current = true;
    fetch(`${url}?info=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (current && data) setFile(data.file ?? null);
      })
      .catch(() => {
        /* the panel simply shows no file */
      })
      .finally(() => {
        if (current) setLoaded(true);
      });
    return () => {
      current = false;
    };
  }, [url]);

  const upload = async (chosen: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!chosen) return;
    const ext = chosen.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["pdf", "doc", "docx"].includes(ext)) return setMessage({ text: t.potentialBadType, ok: false });
    if (chosen.size > MAX_ASSESSMENT_BYTES) return setMessage({ text: t.potentialTooBig, ok: false });
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.append("file", chosen);
      const res = await fetch(url, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFile(data.file);
        setMessage({ text: t.potentialSaved, ok: true });
      } else {
        setMessage({
          text: data.code === "file_too_large" ? t.potentialTooBig : data.code === "file_type_not_allowed" ? t.potentialBadType : t.potentialError,
          ok: false,
        });
      }
    } catch {
      setMessage({ text: t.potentialError, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t.potentialRemoveConfirm)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, { method: "DELETE" });
      if (res.ok) {
        setFile(null);
        setMessage({ text: t.potentialRemoved, ok: true });
      } else {
        setMessage({ text: t.potentialError, ok: false });
      }
    } catch {
      setMessage({ text: t.potentialError, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const button =
    "px-3 py-1.5 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

  return (
    <section
      data-testid="potential-assessment"
      className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-3 print:hidden"
    >
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
          <FileText className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-slate-900 text-sm">{t.potentialTitle}</h3>
          {canEdit && <p className="text-[11px] text-slate-400">{t.potentialDesc}</p>}
        </div>
      </div>

      {loaded && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 dark:border-white/10 px-4 py-3">
          {file ? (
            <div className="min-w-0 text-xs">
              <p data-testid="potential-file-name" className="truncate font-semibold text-slate-800 dark:text-slate-100">
                {file.fileName}
              </p>
              <p className="text-slate-400">
                {formatSize(file.size)} · {t.potentialUploadedOn} {new Date(file.uploadedAt).toLocaleDateString(locale)}
              </p>
            </div>
          ) : (
            <p data-testid="potential-none" className="text-xs text-slate-400">
              {t.potentialNone}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {file && (
              <a
                href={url}
                download
                data-testid="potential-download"
                className={`${button} border-indigo-200 dark:border-indigo-400/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20`}
              >
                <Download className="w-3.5 h-3.5" />
                {t.potentialDownloadBtn}
              </a>
            )}
            {canEdit && (
              <>
                <input
                  ref={input}
                  type="file"
                  accept={ASSESSMENT_ACCEPT}
                  data-testid="potential-input"
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(e) => upload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={busy}
                  data-testid="potential-upload"
                  onClick={() => input.current?.click()}
                  className={`${button} border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {file ? t.potentialReplaceBtn : t.potentialUploadBtn}
                </button>
                {file && (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="potential-remove"
                    onClick={remove}
                    className={`${button} border-rose-200 dark:border-rose-400/30 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.potentialRemoveBtn}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {message && (
        <p
          role="status"
          data-testid="potential-message"
          className={`text-xs font-semibold ${message.ok ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300"}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
