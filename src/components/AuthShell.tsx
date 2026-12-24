"use client";

import React from "react";
import { Compass } from "lucide-react";
import { useApp } from "@/context/AppContext";
import ThemeScope from "@/components/ThemeScope";

/** Dark full-page frame with a white card, shared by the sign-in helper pages (recovery, new password). */
export function AuthShell({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  const { organizationName, t } = useApp();
  return (
    <ThemeScope className="min-h-screen bg-gradient-to-br from-gray-900 via-indigo-950 to-gray-900 text-gray-100 flex flex-col p-4 sm:p-8">
      <div className="max-w-md w-full mx-auto flex items-center gap-3 pb-6">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/30">
          <Compass className="w-6 h-6" />
        </div>
        <span className="font-black text-xl text-white tracking-tight">{organizationName || t.appName}</span>
      </div>
      <div className="max-w-md w-full mx-auto my-auto bg-white dark:bg-gray-800 text-slate-900 p-6 sm:p-8 rounded-3xl shadow-2xl border border-indigo-100 dark:border-white/10 space-y-5">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">{title}</h1>
          {intro && <p className="text-xs text-slate-500 mt-1.5">{intro}</p>}
        </div>
        {children}
      </div>
    </ThemeScope>
  );
}

/** Classes of the text fields of the sign-in helper pages. */
export const inputClass =
  "w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white dark:bg-white/5 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden font-medium text-xs";
/** Classes of the main (submit) button of the sign-in helper pages. */
export const primaryButtonClass =
  "w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/30 transition disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed";
