/**
 * Cross-site request forgery check for the API. The session cookie is SameSite=Lax, which already stops most
 * cross-site POSTs; this is the second layer: a request that changes data and comes from a browser page of
 * another site is refused, whatever the cookie says.
 *
 * Browsers always send Origin on cross-origin writes (and Sec-Fetch-Site on every request). Clients that are
 * not browsers (scripts, the test suite, curl) send neither: they cannot be driven by a victim's browser, so
 * they pass.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** What isCrossSiteWrite needs to know about a request (taken from its headers by src/proxy.ts). */
export interface CsrfContext {
  /** The HTTP method; GET, HEAD and OPTIONS are never refused. */
  method: string;
  /** The Origin header, or null when the request has none. */
  origin: string | null;
  /** The Sec-Fetch-Site header (`same-origin`, `same-site`, `cross-site` or `none`), or null when absent. */
  secFetchSite: string | null;
  /** The Host header of the request (what the browser typed). */
  host: string | null;
  /** Origins that are always allowed: APP_BASE_URL and ALLOWED_ORIGINS. */
  allowedOrigins: string[];
}

/** Origins from APP_BASE_URL and the comma-separated ALLOWED_ORIGINS, normalised ("https://hr.example.it"). */
export function configuredOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const out: string[] = [];
  for (const raw of [env.APP_BASE_URL, ...(env.ALLOWED_ORIGINS ?? "").split(",")]) {
    const value = raw?.trim();
    if (!value) continue;
    try {
      out.push(new URL(value).origin);
    } catch {
      /* ignore a malformed entry */
    }
  }
  return out;
}

/** True when the request must be refused as a cross-site write. */
export function isCrossSiteWrite(ctx: CsrfContext): boolean {
  if (SAFE_METHODS.has(ctx.method.toUpperCase())) return false;

  if (ctx.origin !== null) {
    if (ctx.origin === "null") return true; // sandboxed frames, some redirects
    let parsed: URL;
    try {
      parsed = new URL(ctx.origin);
    } catch {
      return true;
    }
    if (ctx.allowedOrigins.includes(parsed.origin)) return false;
    // Same site as the one being asked (works behind a proxy that keeps the Host header).
    return !(ctx.host && parsed.host.toLowerCase() === ctx.host.toLowerCase());
  }

  // No Origin: a browser that still says where the request comes from can be trusted on "same-origin" or "none".
  if (ctx.secFetchSite !== null) return ctx.secFetchSite !== "same-origin" && ctx.secFetchSite !== "none";
  return false; // not a browser
}
