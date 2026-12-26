import { NextRequest, NextResponse } from "next/server";
import { configuredOrigins, isCrossSiteWrite } from "@/lib/csrf";
import { requestIdFrom } from "@/lib/request-id";

const TEAMS_FRAME_ANCESTORS = "https://teams.microsoft.com https://*.teams.microsoft.com https://*.office.com https://*.microsoft365.com https://*.cloud.microsoft";

/**
 * Runs before every page and API request:
 *  - API: refuses writes that come from another site (CSRF) and keeps responses out of shared caches;
 *  - pages: a Content-Security-Policy with a fresh nonce per request, so only the scripts Next.js itself
 *    emits can run (an injected <script> cannot).
 * The fixed headers (HSTS, nosniff, frame and referrer policy...) are in next.config.ts.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = requestIdFrom(request.headers.get("x-request-id"));

  if (pathname.startsWith("/api/")) {
    const refused = isCrossSiteWrite({
      method: request.method,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      host: request.headers.get("host"),
      allowedOrigins: configuredOrigins(),
    });
    if (refused) {
      return NextResponse.json({ error: "Cross-site request refused" }, { status: 403, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
    }
    // The id is on the request too, so a handler can put it in its log lines, and on the response, so a person can quote it.
    const forwarded = new Headers(request.headers);
    forwarded.set("x-request-id", requestId);
    const response = NextResponse.next({ request: { headers: forwarded } });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Request-Id", requestId);
    return response;
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (React style props, Tailwind) cannot carry a nonce; style injection is a far smaller risk than script injection.
    "style-src 'self' 'unsafe-inline'",
    // Profile photos are links to any https address.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // Only the Teams tab page may be framed, and only by Microsoft 365 (the personal tab of the Teams app).
    pathname === "/teams-tab" ? `frame-ancestors ${TEAMS_FRAME_ANCESTORS}` : "frame-ancestors 'none'",
    ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Request-Id", requestId);
  return response;
}

/**
 * Runs the proxy on every page and API request except static assets and prefetches (it sets the CSP nonce and the request id).
 */
export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|favicon.ico).*)", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] }],
};
