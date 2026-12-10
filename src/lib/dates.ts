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
