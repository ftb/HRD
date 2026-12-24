"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import AppFrame from "@/components/AppFrame";
import PageHeader from "@/components/PageHeader";
import ThemeScope from "@/components/ThemeScope";
import RecognitionsView from "@/components/RecognitionsView";
import { usesSidebarShell } from "@/lib/shell";

/**
 * The recognitions page. Without a session it goes to /login; if an administrator has not switched the module on it says so.
 */
export default function RecognitionsPage() {
  const router = useRouter();
  const { user, t, isLoadingAuth, modules, modulesLoaded } = useApp();

  useEffect(() => {
    if (!isLoadingAuth && !user) router.replace("/login");
  }, [isLoadingAuth, user, router]);

  const withHeaderBar = !usesSidebarShell(user?.role);
  return (
    <ThemeScope className="min-h-screen bg-canvas text-slate-900 flex flex-col font-sans">
      <AppFrame currentTab="recognitions">
        {withHeaderBar ? (
          <PageHeader title={t.recognitionsTitle} subtitle={t.recognitionsIntro} />
        ) : (
          <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-8">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">{t.recognitionsTitle}</h1>
            <p className="mt-1 text-sm text-slate-500">{t.recognitionsIntro}</p>
          </div>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{user && modulesLoaded && (modules.recognitions ? <RecognitionsView /> : <p data-testid="module-disabled" className="rounded-xl border border-slate-200 bg-panel p-6 text-sm text-slate-600">{t.moduleDisabledPage}</p>)}</main>
      </AppFrame>
    </ThemeScope>
  );
}
