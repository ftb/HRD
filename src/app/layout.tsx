import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";

// The Content-Security-Policy carries a nonce that changes on every request, so pages are rendered per request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TalentForge | Opzione B — Piani di Sviluppo Risorse Umane & IDP (MariaDB)",
  description:
    "Opzione B: Piattaforma aziendale multilingue per la gestione dei Piani di Sviluppo delle Risorse Umane (HRDP & IDP), architettura 70-20-10, matrice delle competenze e governance su MariaDB.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased selection:bg-indigo-500 selection:text-white">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
