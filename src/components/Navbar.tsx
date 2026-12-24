"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { RoleType } from "@/types";
import { Award, Compass, LayoutGrid, Menu as MenuIcon, MessagesSquare, X, UserCircle } from "lucide-react";
import BrandMark from "./shell/BrandMark";
import UserMenu from "./shell/UserMenu";
import NotificationBell from "./NotificationBell";
import ThemeChoice from "./shell/ThemeChoice";
import { Avatar, roleLabel } from "./shell/user-bits";

/** A role (kept for the components that still import this name). */
export type RoleView = RoleType;

/** What the navigation needs to know about the page; shared with SidebarLayout. */
export interface NavbarProps {
  /** Section on screen: "plans", a section of the privileged roles, or "profile". */
  currentTab: string;
  /** Switches section on the home page. Without it (profile page) the navigation only links to pages. */
  onSelectTab?: (tab: string) => void;
  /** "New plan" action of the privileged roles (shown in the top bar of their layout). */
  onOpenCreatePlan?: () => void;
  totalPlansCount?: number;
}

/** An entry of the bar: link target, icon and optional badge. */
type Item = {
  id: string;
  label: string;
  icon: typeof Compass;
  href: string;
  badge?: React.ReactNode;
};

/** Classes of an entry, current or not. */
const linkTone = (current: boolean) =>
  current ? "bg-shell-active text-white" : "text-shell-ink hover:bg-white/5 hover:text-white";

/**
 * Navigation bar of employees and managers (HR, HR Development and administrators get the side navigation, see SidebarLayout and
 * AppFrame): dark bar, Plans and Profile on the left, profile menu on the right, hamburger panel below the `lg`
 * breakpoint. Always dark, in light and dark theme alike (so it only uses fixed grays and white, never the neutral
 * scale that the dark theme inverts).
 */
export function Navbar({ currentTab, onSelectTab, totalPlansCount = 0 }: NavbarProps) {
  const router = useRouter();
  const { user, role, t, logout, organizationName, modules } = useApp();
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
    // A manager also has the talent section (9-box and retention risk of the team).
    ...(role === "manager" ? [{ id: "talent", label: t.talentTab, icon: LayoutGrid, href: "/?tab=talent" } satisfies Item] : []),
    ...(modules.oneToOne ? [{ id: "one-to-one", label: t.oneToOneTitle, icon: MessagesSquare, href: "/one-to-one" } satisfies Item] : []),
    ...(modules.recognitions ? [{ id: "recognitions", label: t.recognitionsTitle, icon: Award, href: "/recognitions" } satisfies Item] : []),
    { id: "profile", label: t.profileTitle, icon: UserCircle, href: "/profile" },
  ];

  // The desktop row and the phone panel both exist in the page (one is hidden by CSS): the phone ones get their own ids.
  const testId = (id: string, size: "desktop" | "mobile") => {
    const base = id === "plans" ? "nav-plans" : id === "profile" ? "nav-profile" : id === "one-to-one" ? "nav-one-to-one" : id === "recognitions" ? "nav-recognitions" : `nav-tab-${id}`;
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
    return (
      <Link
        key={item.id}
        {...common}
        href={item.href}
        onClick={(e) => {
          setMobileOpen(false);
          if (item.id === "plans") onSelectTab?.("plans");
          // On the home page the talent section opens in place; with a modifier key the browser opens a new tab as usual.
          if (item.id === "talent" && onSelectTab && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
            e.preventDefault();
            onSelectTab("talent");
          }
        }}
      >
        {content}
      </Link>
    );
  };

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
              <BrandMark />
              <span className="max-w-[12rem] truncate text-base font-semibold text-white">
                {organizationName || t.appName}
              </span>
            </Link>
            <div className="ml-10 hidden items-baseline space-x-2 lg:flex">
              {items.map((item) => renderItem(item, "desktop"))}
            </div>
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            {user ? (
              <>
                <NotificationBell onDark />
                <UserMenu onSignOut={handleLogout} showName onDark />
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-md px-3 py-2 text-sm font-medium text-shell-ink hover:bg-white/5 hover:text-white"
              >
                {t.signInBtn}
              </Link>
            )}
          </div>

          <div className="-mr-2 flex items-center gap-1 lg:hidden">
            {user && <NotificationBell onDark />}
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
                <div className="px-3 py-2">
                  <p className="mb-1.5 text-xs font-medium text-gray-400">{t.themeLabel}</p>
                  <ThemeChoice variant="bar" />
                </div>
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
