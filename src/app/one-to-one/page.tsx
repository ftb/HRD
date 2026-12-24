"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import AppFrame from "@/components/AppFrame";
import PageHeader from "@/components/PageHeader";
import ThemeScope from "@/components/ThemeScope";
import OneToOneView from "@/components/OneToOneView";
import { usesSidebarShell } from "@/lib/shell";

/**
 * The 1:1 meetings page. Without a session it goes to /login; if an administrator has not switched the module on it says so.
 */
export default function OneToOnePage() {
  const router = useRouter();
  const { user, t, isLoadingAuth, modules, modulesLoaded } = useApp();

  useEffect(() => {
    if (!isLoadingAuth && !user) router.replace("/login");
  }, [isLoadingAuth, user, router]);

  const withHeaderBar = !usesSidebarShell(user?.role);
  return (
    <ThemeScope className="min-h-screen bg-canvas text-slate-900 flex flex-col font-sans">
      <AppFrame currentTab="one-to-one">
        {withHeaderBar ? (
          <PageHeader title={t.oneToOneTitle} subtitle={t.oneToOneIntro} />
        ) : (
          <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-8">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">{t.oneToOneTitle}</h1>
            <p className="mt-1 text-sm text-slate-500">{t.oneToOneIntro}</p>
          </div>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{user && modulesLoaded && (modules.oneToOne ? <OneToOneView /> : <p data-testid="module-disabled" className="rounded-xl border border-slate-200 bg-panel p-6 text-sm text-slate-600">{t.moduleDisabledPage}</p>)}</main>
      </AppFrame>
    </ThemeScope>
  );
}
