import { NextRequest, NextResponse } from "next/server";
import { signForPurpose, verifyForPurpose } from "@/lib/session";

/**
 * What must survive the round trip to the identity provider: the state we sent (so the answer is one we asked
 * for), the nonce (bound to the id token) and the PKCE verifier. It travels in a short-lived signed cookie, so
 * any instance can finish a sign-in that another one started and nothing is kept on the server.
 */
export const SSO_COOKIE = "hrd_sso";
const PURPOSE = "sso-state";
const TTL_SECONDS = 10 * 60;

export interface SsoState {
  state: string;
  nonce: string;
  verifier: string;
  exp: number; // unix seconds
}

const options = (maxAge: number) => ({
  httpOnly: true,
  // Lax: the cookie must come back on the redirect from the provider, a top-level navigation from another site.
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/auth/sso",
  maxAge,
});

export function setSsoState(res: NextResponse, s: Omit<SsoState, "exp">, now = Date.now()): void {
  const payload = Buffer.from(JSON.stringify({ ...s, exp: Math.floor(now / 1000) + TTL_SECONDS })).toString("base64url");
  res.cookies.set(SSO_COOKIE, `${payload}.${signForPurpose(PURPOSE, payload)}`, options(TTL_SECONDS));
}

export function clearSsoState(res: NextResponse): void {
  res.cookies.set(SSO_COOKIE, "", options(0));
}

export function readSsoState(req: NextRequest, now = Date.now()): SsoState | null {
  const raw = req.cookies.get(SSO_COOKIE)?.value;
  if (!raw) return null;
  const [payload, signature, ...rest] = raw.split(".");
  if (!payload || !signature || rest.length > 0 || !verifyForPurpose(PURPOSE, payload, signature)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SsoState;
    if (typeof s.state !== "string" || typeof s.nonce !== "string" || typeof s.verifier !== "string" || typeof s.exp !== "number") return null;
    return s.exp < Math.floor(now / 1000) ? null : s;
  } catch {
    return null;
  }
}
