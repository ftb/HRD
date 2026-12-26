"use client";

import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** The switch for the alerts in Microsoft Teams. Shown only when the integration is set up; saved as soon as it is changed. */
export default function NotificationTeamsToggle({ employeeId }: { employeeId: number }) {
  const { t } = useApp();
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    Promise.all([
      fetch("/api/teams/status").then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/employees/${employeeId}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([status, emp]) => {
        if (!current) return;
        setAvailable(Boolean(status?.available));
        if (emp) setOn(emp.notifyTeams !== false);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [employeeId]);

  async function change(value: boolean) {
    setSaving(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifyTeams: value }),
      });
      if (res.ok) setOn(value);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  if (!available || on === null) return null;
  return (
    <div data-testid="notify-teams" className="pt-5 border-t border-slate-100 flex items-start gap-3">
      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
        <MessageSquare className="w-5 h-5" />
      </div>
      <div className="flex-1">
        <label className="cursor-pointer">
          <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <input
              type="checkbox"
              data-testid="notify-teams-toggle"
              checked={on}
              disabled={saving}
              onChange={(e) => void change(e.target.checked)}
              className="size-4 rounded border-slate-300 text-indigo-600"
            />
            {t.notifPrefTeams}
          </span>
          <span className="mt-1 block text-xs text-slate-500">{t.notifPrefTeamsHint}</span>
        </label>
        {failed && <span className="mt-1 block text-xs font-semibold text-rose-600">{t.potentialError}</span>}
      </div>
    </div>
  );
}
