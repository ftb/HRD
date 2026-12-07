"use client";

import type { ReactNode } from "react";
import { useApp } from "@/context/AppContext";
import { themeForRole } from "@/lib/theme";

/**
 * Wraps a screen in the color theme. The `dark:` variants and the dark palette of globals.css only apply below an
 * element with data-theme; `themed={false}` (HR and administrator screens) pins the screen to light.
 *
 * Screens that can be seen before sign-in (login, password reset) pass `role={null}` and `themed`, so they follow the
 * visitor's choice or device.
 */
export default function ThemeScope({
  children,
  themed = true,
  className = "",
}: {
  children: ReactNode;
  themed?: boolean;
  className?: string;
}) {
  const { theme, role, user } = useApp();
  const value = !themed ? "light" : user ? themeForRole(role, theme) : theme;
  return (
    <div data-theme={value} data-testid="theme-scope" className={className}>
      {children}
    </div>
  );
}
