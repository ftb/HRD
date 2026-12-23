import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ssoIdentities } from "@/db/schema";
import { ssoConfig } from "@/lib/auth-mode";
import { discover, logoutUrl } from "@/lib/oidc";
import { appBaseUrl } from "@/lib/mail";
import { clearSessionCookie, readSession } from "@/lib/session";
import { endSessionBySid } from "@/lib/sessions";

/**
 * Ends this session on the server (not just the cookie), so a copy of the cookie stops working too.
 * With OIDC_LOGOUT_AT_IDP, a person who signed in through single sign-on also gets the address that signs them
 * out of the identity provider (`redirect`), which the page then opens.
 *
 * POST /api/auth/logout
 * Access: public — it works with whatever cookie is sent and always answers 200, even without a session.
 * Returns: 200 { success: true, redirect? } and clears the session cookie; `redirect` only when the identity provider logout applies.
 */
export async function POST(req: NextRequest) {
  const session = readSession(req);
  let redirect: string | null = null;
  if (session) {
    await endSessionBySid(session.sid).catch((err) => logger.error("Logout failed", err));
    const cfg = ssoConfig();
    if (cfg?.logoutAtIdp) {
      try {
        const [identity] = await db.select({ id: ssoIdentities.id }).from(ssoIdentities).where(eq(ssoIdentities.employeeId, session.uid)).limit(1);
        if (identity) redirect = logoutUrl(cfg, await discover(cfg), `${appBaseUrl()}/login`);
      } catch (err) {
        logger.error("Could not build the identity provider logout address", err);
      }
    }
  }
  const res = NextResponse.json({ success: true, ...(redirect ? { redirect } : {}) });
  clearSessionCookie(res);
  return res;
}
