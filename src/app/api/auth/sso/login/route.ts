import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { ssoConfig } from "@/lib/auth-mode";
import { authorizeUrl, discover, newToken } from "@/lib/oidc";
import { setSsoState } from "@/lib/sso-state";
import { appBaseUrl } from "@/lib/mail";

/**
 * Starts the sign-in at the identity provider: remembers state, nonce and PKCE verifier, then sends the browser there.
 *
 * Access: public. Query: login_hint (optional, first 255 characters, passed to the provider).
 * Effects: stores state, nonce and PKCE verifier in a cookie (setSsoState).
 * Returns: 303 redirect to the identity provider.
 * Errors: 303 to /login?sso_error=not_configured (no OIDC settings) or idp_unreachable (discovery or start failed).
 */
export async function GET(req: NextRequest) {
  const cfg = ssoConfig();
  const back = (code: string) => NextResponse.redirect(`${appBaseUrl()}/login?sso_error=${code}`, 303);
  if (!cfg) return back("not_configured");

  try {
    const doc = await discover(cfg);
    const state = newToken();
    const nonce = newToken();
    const verifier = newToken(48);
    const hint = req.nextUrl.searchParams.get("login_hint")?.slice(0, 255) || undefined;
    const res = NextResponse.redirect(authorizeUrl(cfg, doc, { state, nonce, verifier, loginHint: hint }), 303);
    setSsoState(res, { state, nonce, verifier });
    return res;
  } catch (err) {
    logger.error("SSO start failed", err);
    return back("idp_unreachable");
  }
}
