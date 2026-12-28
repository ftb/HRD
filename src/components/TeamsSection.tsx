"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, MessageSquare, Send } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The answer of /api/admin/teams. */
interface TeamsState {
  configured: boolean;
  tenantId: string | null;
  clientId: string | null;
  permission: string;
  sent: number;
  failed: number;
}

/**
 * The Teams block of the Integrations page: whether the alerts in Microsoft Teams are set up, the download of the Teams app
 * package, a test alert to the administrator and what was sent in the last 30 days. The registration itself is made in
 * Microsoft Entra and given to the server as environment variables, so nothing secret is entered here.
 */
export function TeamsSection() {
  const { t } = useApp();
  const [state, setState] = useState<TeamsState | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/teams", { cache: "no-store" });
    if (res.ok) setState(await res.json());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  async function test() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/teams/test", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) return setNotice({ ok: false, text: t.tmTestFail.replace("{error}", data?.error ?? "") });
      setNotice({ ok: data.ok, text: data.ok ? t.tmTestOk : t.tmTestFail.replace("{error}", data.error ?? "") });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setNotice(null);
    const res = await fetch("/api/admin/teams/app-package");
    if (!res.ok) return setNotice({ ok: false, text: t.tmDownloadError });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "talentforge-teams-app.zip";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!state) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900" data-testid="teams">
      <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        <MessageSquare className="h-4 w-4" />
        {t.tmTitle}
        <span
          data-testid="teams-state"
          className={`rounded-full px-2 py-0.5 text-xs font-bold ${state.configured ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
        >
          {state.configured ? t.tmOn : t.tmOff}
        </span>
      </h4>
      <p className="max-w-3xl text-xs text-slate-500">{t.tmIntro}</p>

      {!state.configured ? (
        <p className="text-xs text-slate-600" data-testid="teams-off-hint">
          {t.tmOffHint.replace("{permission}", state.permission)}
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            {t.tmClient}: <code className="font-mono">{state.clientId}</code>
          </p>
          <p className="text-xs text-slate-600" data-testid="teams-stats">
            {t.tmStats.replace("{sent}", String(state.sent)).replace("{failed}", String(state.failed))}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void download()} data-testid="teams-download" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15">
              <Download className="h-3.5 w-3.5" />
              {t.tmDownload}
            </button>
            <button type="button" disabled={busy} onClick={() => void test()} data-testid="teams-test" className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
              <Send className="h-3.5 w-3.5" />
              {t.tmTest}
            </button>
          </div>
          <p className="text-xs text-slate-500">{t.tmDownloadHint}</p>
          {notice && (
            <p className={`text-xs font-bold ${notice.ok ? "text-emerald-700" : "text-rose-700"}`} data-testid="teams-notice">
              {notice.text}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
