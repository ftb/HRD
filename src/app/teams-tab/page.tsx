import { translations } from "@/lib/i18n";
import { loadLanguageSettings } from "@/lib/language-settings";
import { appBaseUrl } from "@/lib/mail";

/**
 * The personal tab of the Teams app. Teams shows it inside a frame, where the app itself cannot be shown (it is never
 * framed), so the tab is a plain page with one link that opens TalentForge in the browser. It holds no data and needs no
 * sign-in; it is the only page that may be framed, and only by Microsoft 365 (see proxy.ts and next.config.ts).
 */
export const dynamic = "force-dynamic";

/** The page of the Teams tab. */
export default async function TeamsTab() {
  const { defaultLanguage } = await loadLanguageSettings();
  const t = translations[defaultLanguage];
  let href = "/";
  try {
    href = appBaseUrl();
  } catch {
    href = "/";
  }
  return (
    <main style={{ display: "flex", minHeight: "100vh", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>TalentForge</h1>
      <p style={{ maxWidth: 420, fontSize: 14 }}>{t.teamsTabText}</p>
      <a href={href} target="_blank" rel="noopener noreferrer" data-testid="teams-tab-open" style={{ borderRadius: 12, background: "#4f46e5", color: "#fff", padding: "10px 20px", fontWeight: 700 }}>
        {t.teamsTabOpen}
      </a>
    </main>
  );
}
