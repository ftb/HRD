// The currency of the amounts (costs, budgets) shown on screen: one for the whole organization, set by an administrator.
// Amounts are stored as whole numbers with no currency; changing the setting changes how they are displayed, it does not convert them.

import type { LanguageCode } from "@/lib/languages";

/** Setting that holds the currency (an ISO 4217 code from CURRENCIES). */
export const CURRENCY_KEY = "currency";

/** The selectable currencies, in the order they are listed. */
export const CURRENCIES = ["USD", "EUR", "GBP", "CHF", "CAD", "AUD", "JPY", "SEK", "NOK", "DKK", "PLN"] as const;
/** One of CURRENCIES. */
export type CurrencyCode = (typeof CURRENCIES)[number];

/** The currency used when none is set (the one the amounts were always shown in). */
export const DEFAULT_CURRENCY: CurrencyCode = "USD";

/** True when `value` is one of CURRENCIES (a type guard). */
export const isCurrencyCode = (value: unknown): value is CurrencyCode =>
  typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);

/** The currency from the stored value; a missing or unknown one means DEFAULT_CURRENCY. */
export function parseCurrency(raw: string | null | undefined): CurrencyCode {
  const code = (raw ?? "").trim().toUpperCase();
  return isCurrencyCode(code) ? code : DEFAULT_CURRENCY;
}

/** The locale that sets the number format (separators, position of the symbol) for each interface language. */
const NUMBER_LOCALE: Record<LanguageCode, string> = { en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", it: "it-IT" };

/** An amount with its currency as people of `locale` write it, e.g. "$1,500" (en) or "1.500 €" (it); whole units, no decimals. */
export function formatMoney(amount: number, currency: CurrencyCode, locale: LanguageCode): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat(NUMBER_LOCALE[locale], { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

/** The symbol of a currency in `locale` ("$", "€", "CHF"…), for the labels of the fields. */
export function currencySymbol(currency: CurrencyCode, locale: LanguageCode): string {
  const parts = new Intl.NumberFormat(NUMBER_LOCALE[locale], { style: "currency", currency }).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? currency;
}

/** Placeholder of the labels of the amount fields, e.g. "Cost ({currency})". */
export const CURRENCY_PLACEHOLDER = "{currency}";

/** A label with its placeholder filled in by the symbol: "Cost ({currency})" becomes "Cost (€)". */
export const withCurrency = (label: string, symbol: string): string => label.split(CURRENCY_PLACEHOLDER).join(symbol);
