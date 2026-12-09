"use client";

import type { ReactNode } from "react";
import { useApp } from "@/context/AppContext";

/**
 * Wraps a screen in the color theme. The `dark:` variants and the dark palette of globals.css only apply below an
 * element with data-theme, whose value is the user's choice (or the device, for "system"), also before sign-in.
 */
export default function ThemeScope({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { theme } = useApp();
  return (
    <div data-theme={theme} data-testid="theme-scope" className={className}>
      {children}
    </div>
  );
}
