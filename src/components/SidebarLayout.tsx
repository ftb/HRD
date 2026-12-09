"use client";

import React, { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, BookOpen, Compass, Layers, Menu as MenuIcon, PlusCircle, Settings, Users, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { SECTION_TABS, type SectionTab } from "@/lib/shell";
import type { NavbarProps } from "./Navbar";
import UserMenu from "./shell/UserMenu";
import { Avatar, roleLabel } from "./shell/user-bits";

type Item = { id: string; label: string; icon: typeof Compass; href: string; count?: number };

const SECTION_ICONS: Record<SectionTab, typeof Compass> = {
  analytics: BarChart3,
  competencies: Layers,
  catalog: BookOpen,
  employees: Users,
  admin: Settings,
};

const itemTone = (current: boolean) =>
  current ? "bg-white/5 text-white" : "text-gray-400 hover:bg-white/5 hover:text-white";

/**
 * Layout of HR directors and administrators: fixed dark side navigation on large screens (a slide-in drawer on phones),
 * and a top bar with the current section, the "new plan" action and the profile menu. The side navigation is dark in
 * light and dark theme alike, so it only uses fixed grays and white, never the neutral scale the dark theme inverts;
 * the top bar uses the neutral scale and follows the theme.
 *
 * Children are the page content (with its own <main>). On the home page the items switch section without leaving the
 * page (`onSelectTab`); elsewhere (profile page) they are plain links to `/?tab=<section>`.
 */
export default function SidebarLayout({
  currentTab,
  onSelectTab,
  onOpenCreatePlan,
  totalPlansCount = 0,
  children,
}: NavbarProps & { children: React.ReactNode }) {
  const router = useRouter();
  const { user, role, t, logout, organizationName } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  const closeDrawer = useCallback((returnFocus: boolean) => {
    setDrawerOpen(false);
    if (returnFocus) toggle.current?.focus();
  }, []);

  // Drawer: focus goes in, the page behind does not scroll, and the focus comes back to the button when it closes.
  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  const onDrawerKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeDrawer(true);
    } else if (e.key === "Tab") {
      const focusable = drawer.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === document.body) {
        e.preventDefault();
        first.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  const plansItem: Item = { id: "plans", label: t.plansTab, icon: Compass, href: "/", count: totalPlansCount };
  const sectionLabel: Record<SectionTab, string> = {
    analytics: t.analyticsTab,
    competencies: t.competenciesTab,
    catalog: t.catalogTab,
    employees: t.employeesTab,
    admin: t.adminTab,
  };
  const sections: Item[] = SECTION_TABS.map((id) => ({
    id,
    label: sectionLabel[id],
    icon: SECTION_ICONS[id],
    href: `/?tab=${id}`,
  }));
  const currentLabel =
    currentTab === "profile" ? t.profileTitle : [plansItem, ...sections].find((i) => i.id === currentTab)?.label ?? t.plansTab;

  // The side navigation exists twice (fixed one, drawer): the drawer's ids get the `m-` prefix so they stay unique.
  const testId = (id: string, size: "desktop" | "mobile") => {
    const base = id === "plans" ? "nav-plans" : id === "profile" ? "nav-profile" : `nav-tab-${id}`;
    return size === "mobile" ? base.replace("nav-", "nav-m-") : base;
  };

  const go = (id: string, size: "desktop" | "mobile") => (e: MouseEvent) => {
    if (size === "mobile") closeDrawer(false);
    // On the home page the items change section in place; with a modifier key the browser opens a new tab as usual.
    if (onSelectTab && id !== "profile" && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      onSelectTab(id);
    }
  };

  const renderItem = (item: Item, size: "desktop" | "mobile") => {
    const current = currentTab === item.id;
    return (
      <li key={item.id}>
        <Link
          href={item.href}
          data-testid={testId(item.id, size)}
          aria-current={current ? "page" : undefined}
          onClick={go(item.id, size)}
          className={`${itemTone(current)} group flex gap-x-3 rounded-md p-2 text-sm/6 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
        >
          <item.icon aria-hidden="true" className="size-6 shrink-0" />
          {item.label}
          {item.count ? (
            <span className="ml-auto w-9 min-w-max rounded-full bg-gray-900 px-2.5 py-0.5 text-center text-xs/5 font-medium whitespace-nowrap text-white outline-1 -outline-offset-1 outline-white/15">
              {item.count}
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  const sidebarContent = (size: "desktop" | "mobile") => (
    <div className="relative flex grow flex-col gap-y-5 overflow-y-auto bg-gray-900 px-6 dark:bg-black/25">
      <div className="relative flex h-16 shrink-0 items-center">
        <Link
          href="/"
          data-testid={size === "mobile" ? "nav-m-brand" : "nav-brand"}
          onClick={go("plans", size)}
          className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500 text-white">
            <Compass aria-hidden="true" className="size-5" />
          </span>
          <span className="truncate text-base font-semibold text-white">{organizationName || t.appName}</span>
        </Link>
      </div>
      <nav aria-label={t.mainNavigation} className="relative flex flex-1 flex-col">
        <ul role="list" className="flex flex-1 flex-col gap-y-7">
          <li>
            <ul role="list" className="-mx-2 space-y-1">
              {renderItem(plansItem, size)}
            </ul>
          </li>
          <li>
            <div className="text-xs/6 font-semibold text-gray-400">{t.managementSection}</div>
            <ul role="list" className="-mx-2 mt-2 space-y-1">
              {sections.map((item) => renderItem(item, size))}
            </ul>
          </li>
          {user && (
            <li className="-mx-6 mt-auto">
              <Link
                href="/profile"
                data-testid={testId("profile", size)}
                aria-current={currentTab === "profile" ? "page" : undefined}
                onClick={go("profile", size)}
                className={`${currentTab === "profile" ? "bg-white/5" : ""} flex items-center gap-x-4 px-6 py-3 text-sm/6 font-semibold text-white hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`}
              >
                <Avatar user={user} className="size-8 shrink-0 bg-gray-800" />
                <span className="sr-only">{t.profileTitle}</span>
                <span aria-hidden="true" className="min-w-0">
                  <span className="block truncate">{user.name}</span>
                  <span className="block truncate text-xs/4 font-medium text-gray-400">{roleLabel(role, t)}</span>
                </span>
              </Link>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );

  return (
    <>
      {/* Fixed side navigation (large screens) */}
      <div
        data-testid="app-sidebar"
        className="hidden bg-gray-900 ring-1 ring-white/10 lg:fixed lg:inset-y-0 lg:z-50 lg:flex lg:w-72 lg:flex-col print:hidden!"
      >
        {sidebarContent("desktop")}
      </div>

      {/* Drawer (phones and tablets) */}
      {drawerOpen && (
        <div
          ref={drawer}
          id="sidebar-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={t.mainNavigation}
          data-testid="nav-mobile-panel"
          onKeyDown={onDrawerKey}
          className="fixed inset-0 z-50 flex lg:hidden print:hidden"
        >
          <div aria-hidden="true" onClick={() => closeDrawer(true)} className="fixed inset-0 bg-gray-900/80" />
          <div className="relative mr-16 flex w-full max-w-xs flex-1 ring-1 ring-white/10">
            <div className="absolute top-0 left-full flex w-16 justify-center pt-5">
              <button
                ref={closeButton}
                type="button"
                data-testid="nav-mobile-close"
                onClick={() => closeDrawer(true)}
                className="-m-2.5 p-2.5 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="sr-only">{t.closeMainMenu}</span>
                <X aria-hidden="true" className="size-6 text-white" />
              </button>
            </div>
            {sidebarContent("mobile")}
          </div>
        </div>
      )}

      <div className="flex grow flex-col lg:pl-72 print:pl-0">
        <div
          data-testid="app-topbar"
          className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b border-slate-200 bg-panel px-4 shadow-xs sm:gap-x-6 sm:px-6 lg:px-8 print:hidden"
        >
          <button
            ref={toggle}
            type="button"
            data-testid="nav-mobile-toggle"
            aria-expanded={drawerOpen}
            aria-controls="sidebar-drawer"
            onClick={() => setDrawerOpen(true)}
            className="-m-2.5 p-2.5 text-slate-700 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent lg:hidden"
          >
            <span className="sr-only">{t.openMainMenu}</span>
            <MenuIcon aria-hidden="true" className="size-6" />
          </button>

          <div aria-hidden="true" className="h-6 w-px bg-slate-900/10 lg:hidden" />

          <div className="flex flex-1 items-center gap-x-4 self-stretch lg:gap-x-6">
            <p data-testid="current-section" className="min-w-0 flex-1 truncate text-sm/6 font-semibold text-slate-900">
              {currentLabel}
            </p>
            <div className="flex items-center gap-x-4 lg:gap-x-6">
              {onOpenCreatePlan && (
                <button
                  type="button"
                  data-testid="nav-new-plan"
                  onClick={onOpenCreatePlan}
                  className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <PlusCircle aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">{t.newPlanBtn}</span>
                  <span className="sr-only sm:hidden">{t.newPlanBtn}</span>
                </button>
              )}
              <div aria-hidden="true" className="hidden lg:block lg:h-6 lg:w-px lg:bg-slate-900/10" />
              {user ? (
                <UserMenu onSignOut={handleLogout} className="relative" showName />
              ) : (
                <Link href="/login" className="text-sm font-medium text-slate-700 hover:text-slate-900">
                  {t.signInBtn}
                </Link>
              )}
            </div>
          </div>
        </div>

        {children}
      </div>
    </>
  );
}
