"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { AuthShell, inputClass, primaryButtonClass } from "@/components/AuthShell";

/** The form to choose a new password with the `token` of the recovery link (POST /api/auth/reset-password). */
function ResetForm() {
  const { t } = useApp();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError(t.passwordTooShort);
    if (password !== confirm) return setError(t.passwordsDontMatch);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setDone(true);
      else setError(data.error || "Error");
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t.resetTitle}>
      {done ? (
        <p data-testid="reset-done" className="p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-300 text-xs rounded-xl font-medium">
          {t.resetDone}
        </p>
      ) : !token ? (
        <p data-testid="reset-error" className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-xs rounded-xl font-medium">
          {t.missingTokenNotice}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4 text-xs">
          {error && (
            <p data-testid="reset-error" className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 rounded-xl font-medium">
              {error}
            </p>
          )}
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">{t.newPasswordLabel}</label>
            <input data-testid="reset-password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">{t.confirmPasswordLabel}</label>
            <input data-testid="reset-confirm" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
          </div>
          <button type="submit" disabled={loading} data-testid="reset-submit" className={primaryButtonClass}>
            {t.savePasswordBtn}
          </button>
        </form>
      )}
      <Link href="/login" className="block text-center text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer">
        {t.backToLogin}
      </Link>
    </AuthShell>
  );
}

/**
 * The page opened from the recovery email; Suspense is needed because the form reads the address (`useSearchParams`).
 */
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
