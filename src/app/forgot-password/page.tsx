"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AuthShell, inputClass, primaryButtonClass } from "@/components/AuthShell";

/**
 * Asks for the email to send a recovery link to. The answer is always the same, so the page does not reveal which emails exist.
 */
export default function ForgotPasswordPage() {
  const { t } = useApp();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
    } finally {
      // Same answer whatever happened: the page must not reveal which addresses have an account.
      setSent(true);
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t.forgotTitle} intro={sent ? undefined : t.forgotIntro}>
      {sent ? (
        <p data-testid="forgot-sent" className="p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-300 text-xs rounded-xl font-medium">
          {t.forgotSentNotice}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">{t.corporateEmail}</label>
            <input
              data-testid="forgot-email"
              type="email"
              required
              placeholder="name@company.internal"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>
          <button type="submit" disabled={loading} data-testid="forgot-submit" className={primaryButtonClass}>
            {t.forgotSendBtn}
          </button>
        </form>
      )}
      <Link href="/login" className="block text-center text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer">
        {t.backToLogin}
      </Link>
    </AuthShell>
  );
}
