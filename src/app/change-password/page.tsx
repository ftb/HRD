"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { AuthShell, inputClass, primaryButtonClass } from "@/components/AuthShell";

/** Where a person with a temporary password lands (AppContext sends them here) until they choose their own. */
export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, setUser, logout, t } = useApp();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (password.length < 8) return setError(t.passwordTooShort);
    if (password !== confirm) return setError(t.passwordsDontMatch);
    setLoading(true);
    try {
      const res = await fetch(`/api/employees/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Error");
      setUser({ ...user, mustChangePassword: false });
      router.replace("/");
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t.mustChangeTitle} intro={t.mustChangeIntro}>
      <form onSubmit={submit} className="space-y-4 text-xs">
        {error && (
          <p data-testid="change-error" className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 rounded-xl font-medium">
            {error}
          </p>
        )}
        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">{t.newPasswordLabel}</label>
          <input data-testid="change-password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">{t.confirmPasswordLabel}</label>
          <input data-testid="change-confirm" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
        </div>
        <button type="submit" disabled={loading} data-testid="change-submit" className={primaryButtonClass}>
          {t.savePasswordBtn}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          logout();
          router.replace("/login");
        }}
        className="block w-full text-center text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
      >
        {t.signOut}
      </button>
    </AuthShell>
  );
}
