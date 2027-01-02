import { describe, expect, it } from "vitest";
import { CURRENCIES, DEFAULT_CURRENCY, currencySymbol, formatMoney, isCurrencyCode, parseCurrency, withCurrency } from "@/lib/money";
import { translations } from "@/lib/i18n";

// Intl puts a no-break space between the number and the symbol in some languages; compare with ordinary spaces.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

describe("currency", () => {
  it("parses the stored value, falling back to the default", () => {
    expect(parseCurrency("EUR")).toBe("EUR");
    expect(parseCurrency(" eur ")).toBe("EUR");
    for (const bad of [undefined, null, "", "XXX", "$"]) expect(parseCurrency(bad)).toBe(DEFAULT_CURRENCY);
    expect(DEFAULT_CURRENCY).toBe("USD");
  });

  it("knows which codes are supported", () => {
    for (const code of CURRENCIES) expect(isCurrencyCode(code)).toBe(true);
    expect(isCurrencyCode("eur")).toBe(false);
    expect(isCurrencyCode(42)).toBe(false);
  });

  it("writes an amount as the language on screen does, in whole units", () => {
    expect(formatMoney(1500, "USD", "en")).toBe("$1,500");
    expect(plain(formatMoney(25000, "EUR", "it"))).toBe("25.000 €");
    expect(plain(formatMoney(1500, "EUR", "de"))).toBe("1.500 €");
    expect(plain(formatMoney(25000, "EUR", "fr"))).toBe("25 000 €");
    expect(formatMoney(0, "GBP", "en")).toBe("£0");
    expect(formatMoney(Number.NaN, "USD", "en")).toBe("$0");
  });

  it("gives the symbol of the currency for the field labels", () => {
    expect(currencySymbol("USD", "en")).toBe("$");
    expect(currencySymbol("EUR", "it")).toBe("€");
    expect(currencySymbol("CHF", "de")).toBe("CHF");
  });

  it("fills the placeholder of a label", () => {
    expect(withCurrency("Cost ({currency})", "€")).toBe("Cost (€)");
    expect(withCurrency("No placeholder", "€")).toBe("No placeholder");
  });

  it("no label of the interface still has a fixed dollar sign, in any language", () => {
    for (const [locale, dict] of Object.entries(translations)) {
      for (const [key, text] of Object.entries(dict)) {
        expect(text, `${locale}.${key}`).not.toMatch(/\(\$\)/);
      }
    }
  });
});
