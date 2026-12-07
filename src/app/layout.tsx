import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

// The Content-Security-Policy carries a nonce that changes on every request, so pages are rendered per request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TalentForge | Opzione B — Piani di Sviluppo Risorse Umane & IDP (MariaDB)",
  description:
    "Opzione B: Piattaforma aziendale multilingue per la gestione dei Piani di Sviluppo delle Risorse Umane (HRDP & IDP), architettura 70-20-10, matrice delle competenze e governance su MariaDB.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialTheme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en">
      <body className="bg-canvas text-slate-900 antialiased selection:bg-indigo-500 selection:text-white">
        <AppProvider initialTheme={initialTheme}>{children}</AppProvider>
      </body>
    </html>
  );
}
