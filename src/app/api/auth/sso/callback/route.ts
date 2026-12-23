import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { ssoConfig } from "@/lib/auth-mode";
import { discover, exchangeCode, verifyIdToken } from "@/lib/oidc";
import { resolveSsoEmployee } from "@/lib/sso";
import { clearSsoState, readSsoState } from "@/lib/sso-state";
import { setSessionCookie } from "@/lib/session";
import { createSession } from "@/lib/sessions";
import { recordAudit } from "@/lib/audit";
import { appBaseUrl } from "@/lib/mail";
import { timingSafeEqual } from "node:crypto";

// Constant-time comparison of two strings (the length is not secret).
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Where the identity provider sends the browser back: checks the answer, finds the account, opens the session.
 *
 * Access: public (the identity provider's redirect target). Query: code and state, or error.
 * Effects: on success audit "login.success" (method sso), session cookie set, SSO state cookie cleared.
 * Returns: 303 redirect to /.
 * Errors: always a 303 to /login?sso_error=<code> with not_configured, idp_denied, invalid_state (state cookie missing or
 * different), the reason of resolveSsoEmployee (no_account, deactivated, identity_conflict, email_missing,
 * domain_not_allowed; audited as "login.sso_denied") or sso_failed.
 */
export async function GET(req: NextRequest) {
  const fail = (code: string) => {
    const res = NextResponse.redirect(`${appBaseUrl()}/login?sso_error=${code}`, 303);
    clearSsoState(res);
    return res;
  };

  const cfg = ssoConfig();
  if (!cfg) return fail("not_configured");

  const params = req.nextUrl.searchParams;
  if (params.get("error")) return fail("idp_denied");

  const saved = readSsoState(req);
  const code = params.get("code");
  const state = params.get("state");
  // The state is the proof that this answer belongs to a sign-in this browser started (login CSRF).
  if (!saved || !code || !state || !same(state, saved.state)) return fail("invalid_state");

  try {
    const doc = await discover(cfg);
    const idToken = await exchangeCode(cfg, doc, code, saved.verifier);
    const claims = await verifyIdToken(cfg, doc, idToken, saved.nonce);

    const result = await resolveSsoEmployee(cfg, claims);
    if (!result.ok) {
      await recordAudit(null, "login.sso_denied", "employee", null, { reason: result.reason, email: result.email });
      return fail(result.reason);
    }

    const { employee } = result;
    await recordAudit({ id: employee.id, name: employee.name }, "login.success", "employee", employee.id, { method: "sso", link: result.how });
    const res = NextResponse.redirect(`${appBaseUrl()}/`, 303);
    clearSsoState(res);
    setSessionCookie(res, employee.id, employee.role, await createSession(employee.id, req.headers));
    return res;
  } catch (err) {
    logger.error("SSO callback failed", err);
    return fail("sso_failed");
  }
}
