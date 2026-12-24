import { NextResponse } from "next/server";
import { authMode, ssoEnabled } from "@/lib/auth-mode";

/**
 * What the sign-in page needs to know: whether to offer single sign-on and whether the password form is the main way in.
 *
 * Access: public (the sign-in page reads it).
 * Returns: 200 { ssoEnabled, passwordPrimary, mode } — mode is AUTH_MODE ("password", "both" or "sso"); passwordPrimary is false only
 * when the mode is "sso" and single sign-on is actually configured.
 */
export async function GET() {
  const mode = authMode();
  const sso = ssoEnabled();
  return NextResponse.json({
    ssoEnabled: sso,
    // In sso mode the password form stays, for the local administrators (break-glass), but is not the main way in.
    passwordPrimary: mode !== "sso" || !sso,
    mode,
  });
}
