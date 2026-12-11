"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ChevronDown, LogOut, User as UserIcon, UserCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import ThemeChoice from "./ThemeChoice";
import { Avatar, roleLabel } from "./user-bits";

/**
 * Profile dropdown of the navigation bar (desktop). Own implementation of the menu pattern, so no UI library is
 * needed: Enter/Space/ArrowDown open it, arrows move between items, Escape closes and gives the focus back, a click or
 * Tab outside closes it.
 */
export default function UserMenu({
  onSignOut,
  className = "relative ml-3",
  showName = false,
  onDark = false,
}: {
  onSignOut: () => void;
  className?: string;
  /** Light bar (side-navigation layout): the name and a chevron next to the avatar on large screens. */
  showName?: boolean;
  /** Dark bar (top navigation of employees and managers): light text for the name. */
  onDark?: boolean;
}) {
  const { user, role, t } = useApp();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const items = useCallback(
    () => Array.from(wrapper.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []),
    [],
  );
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  if (!user) return null;

  const move = (delta: number | "first" | "last") => {
    const list = items();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next = delta === "first" ? 0 : delta === "last" ? list.length - 1 : (at + delta + list.length) % list.length;
    list[next]?.focus();
  };

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => move(e.key === "ArrowDown" ? "first" : "last"));
    }
  };
  const onPanelKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      move("first");
    } else if (e.key === "End") {
      e.preventDefault();
      move("last");
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const itemClass =
    "flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-hidden dark:text-gray-200 dark:hover:bg-white/10 dark:focus:bg-white/10";

  return (
    <div ref={wrapper} className={className}>
      <button
        ref={button}
        type="button"
        data-testid="user-menu-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
        className="relative flex max-w-xs items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="absolute -inset-1.5" />
        <span className="sr-only">{t.openUserMenu}</span>
        <Avatar user={user} className="size-8" />
        {showName && (
          <span className="hidden lg:flex lg:items-center" aria-hidden="true" data-testid="user-menu-name">
            <span className={`ml-2 max-w-[14rem] truncate text-sm/6 font-semibold ${onDark ? "text-white" : "text-slate-900"}`}>
              {user.name}
            </span>
            <ChevronDown className="ml-2 size-5 text-gray-400" />
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="menu"
          aria-label={user.name}
          data-testid="user-menu"
          onKeyDown={onPanelKey}
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-md bg-white py-1 shadow-lg outline-1 outline-black/5 dark:bg-gray-800 dark:outline-white/10"
        >
          <div className="border-b border-gray-100 px-4 py-3 dark:border-white/10">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{user.name}</p>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
            <p className="mt-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">{roleLabel(role, t)}</p>
          </div>

          <Link href="/profile" role="menuitem" tabIndex={-1} onClick={() => close(false)} className={itemClass}>
            <UserIcon aria-hidden="true" className="size-4 text-gray-400" />
            {t.profileTitle}
          </Link>

          <div className="px-3 py-2">
            <p className="mb-1.5 px-1 text-xs font-medium text-gray-500 dark:text-gray-400">{t.themeLabel}</p>
            <ThemeChoice variant="menu" />
          </div>

          <Link href="/login" role="menuitem" tabIndex={-1} onClick={() => close(false)} className={itemClass}>
            <UserCheck aria-hidden="true" className="size-4 text-gray-400" />
            {t.switchAccount}
          </Link>

          <div className="my-1 border-t border-gray-100 dark:border-white/10" />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-testid="user-menu-signout"
            onClick={() => {
              close(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 focus:bg-rose-50 focus:outline-hidden dark:text-rose-300 dark:hover:bg-rose-500/10 dark:focus:bg-rose-500/10"
          >
            <LogOut aria-hidden="true" className="size-4" />
            {t.signOut}
          </button>
        </div>
      )}
    </div>
  );
}
