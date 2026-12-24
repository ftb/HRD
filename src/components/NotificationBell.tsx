"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { notificationText } from "@/lib/notifications-text";
import type { NotificationKind } from "@/lib/notification-rules";

/** A notification as /api/notifications returns it; `params` fill the translated text (see notificationText). */
interface Item {
  id: number;
  kind: NotificationKind;
  planId: number | null;
  params: { planTitle?: string; date?: string; days?: number; otherName?: string };
  createdAt: string;
  read: boolean;
}

/** How often the bell asks the server for new notifications (2 minutes). */
const POLL_MS = 2 * 60 * 1000;

/** How long ago, in the person's language ("3 h ago"): rounded to the minute, hour or day. */
function ago(iso: string, locale: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86400), "day");
}

/**
 * The bell of the navigation bar: unread count, and a list of the latest notifications. Opening one marks it as read and
 * opens its plan. The list is fetched when the page opens, every two minutes and when the tab is shown again.
 */
export default function NotificationBell({ onDark = false }: { onDark?: boolean }) {
  const { user, t, locale } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items);
      setUnread(data.unreadCount);
    } catch {
      /* the bell keeps what it had */
    }
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    // Not called straight in the effect body: the first fetch and every later one come from this timer and the listener.
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, refresh]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  const formatDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC" });
  const textOf = (n: Item) =>
    notificationText(n.kind, { planTitle: n.params.planTitle ?? "", date: n.params.date, days: n.params.days, otherName: n.params.otherName }, locale, formatDate);

  const markAll = async () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) }).catch(() => {});
  };

  const openItem = async (n: Item) => {
    setOpen(false);
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
      void fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [n.id] }) }).catch(() => {});
    }
    if (n.planId === null) return;
    // On the home page the plan opens in place; from any other page the home page opens it.
    if (pathname === "/") window.dispatchEvent(new CustomEvent("hrd:open-plan", { detail: n.planId }));
    else router.push(`/?plan=${n.planId}`);
  };

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        data-testid="notification-bell"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void refresh();
        }}
        className={`relative rounded-full p-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          onDark ? "text-gray-300 hover:text-white" : "text-gray-400 hover:text-gray-600"
        }`}
      >
        <span className="sr-only">
          {t.notifBell}
          {unread > 0 ? ` (${unread})` : ""}
        </span>
        <Bell aria-hidden="true" className="size-5" />
        {unread > 0 && (
          <span
            data-testid="notification-count"
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t.notifBell}
          data-testid="notification-panel"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] origin-top-right rounded-md bg-white shadow-lg outline-1 outline-black/5 dark:bg-gray-800 dark:outline-white/10"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5 dark:border-white/10">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{t.notifBell}</p>
            {unread > 0 && (
              <button type="button" data-testid="notification-mark-all" onClick={markAll} className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-300">
                {t.notifMarkAll}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p data-testid="notification-empty" className="px-4 py-6 text-center text-xs text-gray-500 dark:text-gray-400">
              {t.notifEmpty}
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto dark:divide-white/10">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    data-testid={`notification-${n.id}`}
                    data-read={n.read ? "true" : "false"}
                    onClick={() => openItem(n)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-indigo-600"}`} />
                    <span className="min-w-0">
                      <span className={`block text-xs ${n.read ? "text-gray-500 dark:text-gray-400" : "font-semibold text-gray-900 dark:text-white"}`}>{textOf(n)}</span>
                      <span className="mt-0.5 block text-[11px] text-gray-400">{ago(n.createdAt, locale)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
