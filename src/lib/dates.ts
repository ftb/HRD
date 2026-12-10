// Date shown next to a signature. `ms` is epoch milliseconds (null when pending, or signed before dates were recorded).
export function formatSignedDate(ms: number | null | undefined, locale: string, short = false): string {
  if (ms == null) return "";
  return new Date(ms).toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: short ? "2-digit" : "numeric",
    timeZone: "UTC",
  });
}

/** A day written YYYY-MM-DD (start or planned end of a plan) in the language of the interface. */
export function formatPlanDate(iso: string | null | undefined, locale: string): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return iso ?? "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}
