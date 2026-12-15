"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The switch for the email copy of the notifications (they always appear in the app). Saved as soon as it is changed. */
export default function NotificationEmailToggle({ employeeId }: { employeeId: number }) {
  const { t } = useApp();
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    fetch(`/api/employees/${employeeId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (current && data) setOn(data.notifyEmail !== false);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [employeeId]);

  const change = async (value: boolean) => {
    setSaving(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifyEmail: value }),
      });
      if (res.ok) setOn(value);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (on === null) return null;
  return (
    <div data-testid="notify-email" className="pt-5 border-t border-slate-100 flex items-start gap-3">
      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
        <Bell className="w-5 h-5" />
      </div>
      <label className="flex-1 cursor-pointer">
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
        {failed && <span className="mt-1 block text-xs font-semibold text-rose-600">{t.potentialError}</span>}
      </label>
    </div>
  );
}
