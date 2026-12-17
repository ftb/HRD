"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The switch for the email copy of the notifications (they always appear in the app). Saved as soon as it is changed. */
export default function NotificationEmailToggle({ employeeId }: { employeeId: number }) {
  const { t } = useApp();
  const [on, setOn] = useState<boolean | null>(null);
  const [mode, setMode] = useState<string>("immediate");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    fetch(`/api/employees/${employeeId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (current && data) {
          setOn(data.notifyEmail !== false);
          setMode(["immediate", "daily", "weekly"].includes(data.notifyEmailMode) ? data.notifyEmailMode : "immediate");
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [employeeId]);

  const save = async (body: { notifyEmail?: boolean; notifyEmailMode?: string }, apply: () => void) => {
    setSaving(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) apply();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const change = (value: boolean) => save({ notifyEmail: value }, () => setOn(value));
  const changeMode = (value: string) => save({ notifyEmailMode: value }, () => setMode(value));

  if (on === null) return null;
  return (
    <div data-testid="notify-email" className="pt-5 border-t border-slate-100 flex items-start gap-3">
      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
        <Bell className="w-5 h-5" />
      </div>
      <div className="flex-1">
        <label className="cursor-pointer">
          <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <input
              type="checkbox"
              data-testid="notify-email-toggle"
              checked={on}
              disabled={saving}
              onChange={(e) => change(e.target.checked)}
              className="size-4 rounded border-slate-300 text-indigo-600"
            />
            {t.notifPrefEmail}
          </span>
          <span className="mt-1 block text-xs text-slate-500">{t.notifPrefEmailHint}</span>
        </label>
        {on && (
          <div className="mt-3 max-w-md">
            <label htmlFor="notify-email-mode" className="block text-xs font-semibold text-slate-700 mb-1">
              {t.notifPrefMode}
            </label>
            <select
              id="notify-email-mode"
              data-testid="notify-email-mode"
              value={mode}
              disabled={saving}
              onChange={(e) => changeMode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:bg-gray-900"
            >
              <option value="immediate">{t.notifPrefModeImmediate}</option>
              <option value="daily">{t.notifPrefModeDaily}</option>
              <option value="weekly">{t.notifPrefModeWeekly}</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">{t.notifPrefModeHint}</p>
          </div>
        )}
        {failed && <span className="mt-1 block text-xs font-semibold text-rose-600">{t.potentialError}</span>}
      </div>
    </div>
  );
}
