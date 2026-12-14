import { describe, expect, it } from "vitest";
import { translations } from "@/lib/i18n";

// The four tabs of the profile page are translated in every language (the security one used to be fixed in English).
describe("profile tab labels", () => {
  it("every language has its own, non-empty label for each tab", () => {
    for (const [locale, t] of Object.entries(translations)) {
      for (const key of ["cvTab", "personalInfoTab", "preferencesTab", "securityTab"] as const) {
        expect(t[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });

  it("the security tab is translated, not copied from English", () => {
    const en = translations.en.securityTab;
    for (const [locale, t] of Object.entries(translations)) {
      if (locale !== "en") expect(t.securityTab, locale).not.toBe(en);
    }
    expect(translations.it.securityTab).toBe("Sicurezza");
  });
});
