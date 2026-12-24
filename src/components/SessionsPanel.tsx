"use client";

import React, { useEffect, useState } from "react";
import { LogOut, Monitor, Smartphone } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** A session as /api/sessions lists it (never the session id itself); `lastSeenAt` is in ms since epoch. */
interface SessionInfo {
  id: number;
  current: boolean;
  createdAt: string;
  lastSeenAt: number;
  userAgent: string | null;
  ip: string | null;
}

/** "Chrome on Windows" from a User-Agent string; good enough to recognise a device, not a precise parser. */
export function describeUserAgent(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: "?", mobile: false };
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return { label: os ? `${browser} · ${os}` : browser, mobile: /Mobile|Android|iPhone/.test(ua) };
}

/**
 * The sessions of the signed-in person (no `employeeId`), or of an employee when HR or an administrator
 * passes one. Ending a session signs that browser or device out at once; the server decides who may.
 */
export function SessionsPanel({ employeeId, onClose }: { employeeId?: number; onClose?: () => void }) {
  const { t, locale, logout } = useApp();
  const own = employeeId === undefined;
  const base = own ? "/api/auth/sessions" : `/api/employees/${employeeId}/sessions`;
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0); // bumped to load the list again
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(base);
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) return setError(data.error || t.sessionsLoadError);
        setError(null);
        setSessions(data.sessions);
      } catch {
        if (!cancelled) setError(t.sessionsLoadError);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base, version, t.sessionsLoadError]);

  const revokeOne = async (s: SessionInfo) => {
    if (!window.confirm(t.sessionRevokeConfirm)) return;
    const res = await fetch(`${base}/${s.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return window.alert(data.error || "Error");
    if (data.current) return logout(); // that was this very session: it is a sign-out
    reload();
  };

  const revokeAll = async () => {
    if (!window.confirm(own ? t.sessionsRevokeOthersConfirm : t.sessionsSignOutAllConfirm)) return;
    const res = await fetch(base, { method: "DELETE" });
    if (!res.ok) return window.alert((await res.json().catch(() => ({}))).error || "Error");
    reload();
  };

  const when = (ms: number | string) => new Date(ms).toLocaleString(locale);
  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <div data-testid="sessions-panel" className="space-y-4 text-xs">
      {error && <p className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 rounded-xl font-medium">{error}</p>}
      {sessions && sessions.length === 0 && <p className="text-slate-500">{t.sessionsNoOthers}</p>}
      <ul className="space-y-2">
        {(sessions ?? []).map((s) => {
          const device = describeUserAgent(s.userAgent);
          const Icon = device.mobile ? Smartphone : Monitor;
          return (
            <li key={s.id} data-testid={`session-${s.id}`} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
              <Icon className="w-5 h-5 text-slate-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                  <span>{device.label}</span>
                  {s.current && (
                    <span data-testid="session-current" className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      {t.sessionThisOne}
                    </span>
                  )}
                </div>
                <div className="text-slate-500">
                  {s.ip ? `${s.ip} · ` : ""}
                  {t.sessionLastActive}: {when(s.lastSeenAt)} · {t.sessionSignedInAt}: {when(s.createdAt)}
                </div>
              </div>
              {(!s.current || own) && (
                <button
                  type="button"
                  data-testid={`session-revoke-${s.id}`}
                  onClick={() => revokeOne(s)}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-400/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.sessionRevokeBtn}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3">
        {own ? (
          <button
            type="button"
            data-testid="sessions-revoke-others"
            disabled={others === 0}
            onClick={revokeAll}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {t.sessionsRevokeOthersBtn}
          </button>
        ) : (
          <button
            type="button"
            data-testid="sessions-sign-out-all"
            disabled={(sessions ?? []).length === 0}
            onClick={revokeAll}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {t.sessionsSignOutAllBtn}
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold cursor-pointer">
            {t.sessionsClose}
          </button>
        )}
      </div>
    </div>
  );
}
