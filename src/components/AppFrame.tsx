"use client";

import type { ReactNode } from "react";
import { useApp } from "@/context/AppContext";
import { usesSidebarShell } from "@/lib/shell";
import { Navbar, type NavbarProps } from "./Navbar";
import SidebarLayout from "./SidebarLayout";

/**
 * Navigation of a screen, by role: HR directors and administrators get the side navigation and top bar, everyone else
 * the navigation bar. The children are the rest of the page (header bar, <main>).
 */
export default function AppFrame({
  children,
  ...nav
}: NavbarProps & { children: ReactNode }) {
  const { role, isLoadingAuth } = useApp();
  // Until the session is known the role is not, and the wrong navigation would flash: an empty dark bar holds the place.
  if (isLoadingAuth)
    return (
      <>
        <div
          aria-hidden="true"
          data-testid="app-nav-loading"
          className="h-16 shrink-0 bg-shell print:hidden"
        />
        {children}
      </>
    );
  if (usesSidebarShell(role))
    return <SidebarLayout {...nav}>{children}</SidebarLayout>;
  return (
    <>
      <Navbar {...nav} />
      {children}
    </>
  );
}
