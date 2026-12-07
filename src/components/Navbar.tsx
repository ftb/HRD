"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { RoleType } from "@/types";
import { usesThemedShell } from "@/lib/theme";
import { Compass, Menu as MenuIcon, X, BarChart3, Layers, BookOpen, Users, Settings, PlusCircle, UserCircle } from "lucide-react";
import UserMenu from "./shell/UserMenu";
import ThemeChoice from "./shell/ThemeChoice";
import { Avatar, roleLabel } from "./shell/user-bits";

export type RoleView = RoleType;

interface NavbarProps {
  /** Section on screen: "plans", the tabs of HR and administrators, or "profile". */
  currentTab: string;
  /** Switches section on the home page. Without it (profile page) the bar only links to pages. */
  onSelectTab?: (tab: string) => void;
  onOpenCreatePlan?: () => void;
  totalPlansCount?: number;
}

type Item = {
  id: string;
  label: string;
  icon: typeof Compass;
  href?: string;
  badge?: React.ReactNode;
};

const linkTone = (current: boolean) =>
  current ? "bg-shell-active text-white" : "text-shell-ink hover:bg-white/5 hover:text-white";

/**
 * Navigation bar of the application shell, shared by every role: dark bar, items on the left, profile menu on the
 * right, hamburger panel below the `lg` breakpoint. Always dark, in light and dark theme alike (so it only uses fixed
 * grays and white, never the neutral scale that the dark theme inverts). Employees and managers have Plans and Profile;
 * HR and administrators also get the management sections.
 */
export function Navbar({ currentTab, onSelectTab, onOpenCreatePlan, totalPlansCount = 0 }: NavbarProps) {
  const router = useRouter();
  const { user, role, t, logout, organizationName } = useApp();
  const isPrivileged = role === "administrator" || role === "hr_director";
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    router.push("/login");
  };

  const items: Item[] = [
    {
      id: "plans",
      label: t.plansTab,
      icon: Compass,
      href: "/",
      badge: totalPlansCount > 0 && (
        <span className="ml-2 rounded-full bg-white/10 px-1.5 text-xs font-semibold text-white">{totalPlansCount}</span>
      ),
    },
  ];
  if (usesThemedShell(role)) items.push({ id: "profile", label: t.profileTitle, icon: UserCircle, href: "/profile" });
  if (isPrivileged && onSelectTab) {
    items.push(
      { id: "analytics", label: t.analyticsTab, icon: BarChart3 },
      { id: "competencies", label: t.competenciesTab, icon: Layers },
      { id: "catalog", label: t.catalogTab, icon: BookOpen },
      { id: "employees", label: t.employeesTab, icon: Users },
      {
        id: "admin",
        label: t.adminTab,
        icon: Settings,
        badge: (
          <span className="ml-2 rounded-full bg-white/10 px-1.5 text-[10px] font-semibold text-white">
            {role === "administrator" ? "Admin" : "HR"}
          </span>
        ),
      },
    );
  }

  // Management sections of HR and administrators are many and long: they get their own row under the bar on large screens.
  const topItems = items.filter((i) => i.id === "plans" || i.id === "profile");
  const sectionItems = items.filter((i) => i.id !== "plans" && i.id !== "profile");

  // The desktop row and the phone panel both exist in the page (one is hidden by CSS): the phone ones get their own ids.
  const testId = (id: string, size: "desktop" | "mobile") => {
    const base = id === "plans" ? "nav-plans" : id === "profile" ? "nav-profile" : `nav-tab-${id}`;
    return size === "mobile" ? base.replace("nav-", "nav-m-") : base;
  };

  const renderItem = (item: Item, size: "desktop" | "mobile") => {
    const current = currentTab === item.id;
    const className = `${linkTone(current)} flex items-center rounded-md px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
      size === "desktop" ? "text-sm whitespace-nowrap" : "w-full text-base"
    }`;
    const content = (
      <>
        <item.icon aria-hidden="true" className="mr-2 size-4 shrink-0" />
        <span>{item.label}</span>
        {item.badge}
      </>
    );
    const common = {
      "data-testid": testId(item.id, size),
      "aria-current": current ? ("page" as const) : undefined,
      className,
    };
    if (item.href) {
      return (
        <Link
          key={item.id}
          {...common}
          href={item.href}
          onClick={() => {
            setMobileOpen(false);
            if (item.id === "plans") onSelectTab?.("plans");
          }}
        >
          {content}
        </Link>
      );
    }
    return (
      <button
        key={item.id}
        {...common}
        type="button"
        onClick={() => {
          setMobileOpen(false);
          onSelectTab?.(item.id);
        }}
      >
        {content}
      </button>
    );
  };

  const createPlan = (size: "desktop" | "mobile") =>
    isPrivileged &&
    onOpenCreatePlan && (
    <button
      type="button"
      data-testid={size === "mobile" ? "nav-m-new-plan" : "nav-new-plan"}
      onClick={() => {
        setMobileOpen(false);
        onOpenCreatePlan();
      }}
      className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <PlusCircle aria-hidden="true" className="size-4" />
      <span>{t.newPlanBtn}</span>
    </button>
  );

  return (
    <nav
      aria-label={t.mainNavigation}
      className="sticky top-0 z-40 bg-shell print:hidden dark:border-b dark:border-white/10"
      data-testid="app-navbar"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center">
            <Link
              href="/"
              data-testid="nav-brand"
              onClick={() => onSelectTab?.("plans")}
              className="flex shrink-0 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-500 text-white">
                <Compass aria-hidden="true" className="size-5" />
              </span>
              <span className="max-w-[12rem] truncate text-base font-semibold text-white">
                {organizationName || t.appName}
              </span>
            </Link>
            <div className="ml-10 hidden items-baseline space-x-2 lg:flex">
              {topItems.map((item) => renderItem(item, "desktop"))}
            </div>
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            {createPlan("desktop")}
            {user ? (
              <UserMenu onSignOut={handleLogout} />
            ) : (
              <Link
                href="/login"
                className="rounded-md px-3 py-2 text-sm font-medium text-shell-ink hover:bg-white/5 hover:text-white"
              >
                {t.signInBtn}
              </Link>
            )}
          </div>

          <div className="-mr-2 flex lg:hidden">
            <button
              type="button"
              data-testid="nav-mobile-toggle"
              aria-expanded={mobileOpen}
              aria-controls="main-menu"
              onClick={() => setMobileOpen((v) => !v)}
              className="relative inline-flex items-center justify-center rounded-md p-2 text-gray-400 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="absolute -inset-0.5" />
              <span className="sr-only">{mobileOpen ? t.closeMainMenu : t.openMainMenu}</span>
              {mobileOpen ? <X aria-hidden="true" className="size-6" /> : <MenuIcon aria-hidden="true" className="size-6" />}
            </button>
          </div>
        </div>
      </div>

      {sectionItems.length > 0 && (
        <div className="hidden border-t border-white/10 lg:block">
          <div className="mx-auto flex max-w-7xl items-center space-x-2 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
            {sectionItems.map((item) => renderItem(item, "desktop"))}
          </div>
        </div>
      )}

      {mobileOpen && (
        <div id="main-menu" data-testid="nav-mobile-panel" className="lg:hidden">
          <div className="space-y-1 px-2 pt-2 pb-3 sm:px-3">{items.map((item) => renderItem(item, "mobile"))}</div>
          {user ? (
            <div className="border-t border-white/10 pt-4 pb-3">
              <div className="flex items-center px-5">
                <Avatar user={user} className="size-10 shrink-0" />
                <div className="ml-3 min-w-0">
                  <div className="truncate text-base/5 font-medium text-white">{user.name}</div>
                  <div className="truncate text-sm font-medium text-gray-400">{user.email}</div>
                  <div className="text-xs font-medium text-indigo-300">{roleLabel(role, t)}</div>
                </div>
              </div>
              <div className="mt-3 space-y-1 px-2">
                {isPrivileged && onOpenCreatePlan && <div className="px-1 pb-1">{createPlan("mobile")}</div>}
                {usesThemedShell(role) && (
                  <div className="px-3 py-2">
                    <p className="mb-1.5 text-xs font-medium text-gray-400">{t.themeLabel}</p>
                    <ThemeChoice variant="bar" />
                  </div>
                )}
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-md px-3 py-2 text-base font-medium text-gray-400 hover:bg-white/5 hover:text-white"
                >
                  {t.profileTitle}
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-md px-3 py-2 text-base font-medium text-gray-400 hover:bg-white/5 hover:text-white"
                >
                  {t.switchAccount}
                </Link>
                <button
                  type="button"
                  data-testid="nav-mobile-signout"
                  onClick={handleLogout}
                  className="block w-full rounded-md px-3 py-2 text-left text-base font-medium text-rose-300 hover:bg-white/5"
                >
                  {t.signOut}
                </button>
              </div>
            </div>
          ) : (
            <div className="border-t border-white/10 px-2 py-3">
              <Link href="/login" className="block rounded-md px-3 py-2 text-base font-medium text-gray-300 hover:bg-white/5">
                {t.signInBtn}
              </Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
