"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { THEMES, type Theme } from "@/lib/theme";

/** Icon of each theme choice. */
const ICONS: Record<Theme, typeof Sun> = { system: Monitor, light: Sun, dark: Moon };

/**
 * System / light / dark selector. "menu" sits inside the white or dark popover of the user menu (menuitemradio items
 * of that menu); "bar" sits on the dark navigation bar, in the mobile panel (an ordinary radio group).
 */
export default function ThemeChoice({ variant }: { variant: "menu" | "bar" }) {
  const { theme, setTheme, t } = useApp();
  const labels: Record<Theme, string> = { system: t.themeSystem, light: t.themeLight, dark: t.themeDark };
  const inMenu = variant === "menu";

  return (
    <div
      role={inMenu ? "group" : "radiogroup"}
      aria-label={t.themeLabel}
      data-testid="theme-choice"
      className={`flex gap-0.5 rounded-md p-0.5 ${inMenu ? "bg-gray-100 dark:bg-white/10" : "bg-white/5"}`}
    >
      {THEMES.map((value) => {
        const Icon = ICONS[value];
        const selected = theme === value;
        const tone = inMenu
          ? selected
            ? "bg-white text-gray-900 shadow-sm dark:bg-gray-600 dark:text-white"
            : "text-gray-500 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
          : selected
            ? "bg-gray-900 text-white"
            : "text-gray-400 hover:text-white";
        return (
          <button
            key={value}
            type="button"
            role={inMenu ? "menuitemradio" : "radio"}
            aria-checked={selected}
            data-testid={`theme-option-${value}`}
            onClick={() => setTheme(value)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${tone}`}
          >
            <Icon aria-hidden="true" className="size-3.5" />
            <span>{labels[value]}</span>
          </button>
        );
      })}
    </div>
  );
}
