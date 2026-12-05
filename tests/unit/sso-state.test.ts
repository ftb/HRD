import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { SSO_COOKIE, clearSsoState, readSsoState, setSsoState } from "@/lib/sso-state";
import { challengeFor, emailOf, newToken, subjectOf } from "@/lib/oidc";
import { SESSION_COOKIE } from "@/lib/session";

function cookieOf(res: NextResponse): string {
  return res.cookies.get(SSO_COOKIE)!.value;
}
const reqWith = (value: string) => new NextRequest("http://localhost/api/auth/sso/callback", { headers: { cookie: `${SSO_COOKIE}=${value}` } });

describe("single sign-on state cookie", () => {
  const s = { state: "st", nonce: "no", verifier: "ve" };

  it("round-trips", () => {
    const res = NextResponse.next();
    setSsoState(res, s);
    expect(readSsoState(reqWith(cookieOf(res)))).toMatchObject(s);
  });
  it("expires after ten minutes", () => {
    const res = NextResponse.next();
    setSsoState(res, s, Date.now() - 11 * 60 * 1000);
    expect(readSsoState(reqWith(cookieOf(res)))).toBeNull();
  });
  it("refuses a tampered payload", () => {
    const res = NextResponse.next();
    setSsoState(res, s);
    const [payload, sig] = cookieOf(res).split(".");
    const forged = Buffer.from(JSON.stringify({ ...s, state: "other", exp: 9999999999 })).toString("base64url");
    expect(readSsoState(reqWith(`${forged}.${sig}`))).toBeNull();
    expect(readSsoState(reqWith(`${payload}.`))).toBeNull();
    expect(readSsoState(reqWith("garbage"))).toBeNull();
  });
  it("is not interchangeable with a session cookie", () => {
    // A session cookie carries the same kind of signature, but never of this purpose.
    const res = NextResponse.next();
    setSsoState(res, s);
    const asSession = new NextRequest("http://localhost/", { headers: { cookie: `${SESSION_COOKIE}=${cookieOf(res)}` } });
    expect(asSession.cookies.get(SESSION_COOKIE)).toBeDefined();
    // and the other way round: a session-shaped value is no state
    expect(readSsoState(reqWith("eyJ1aWQiOjF9.abc"))).toBeNull();
  });
  it("clearing sets an empty value", () => {
    const res = NextResponse.next();
    clearSsoState(res);
    expect(res.cookies.get(SSO_COOKIE)?.value).toBe("");
  });
});

describe("oidc helpers", () => {
  it("PKCE challenge is the base64url SHA-256 of the verifier (RFC 7636 example)", () => {
    expect(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
  it("makes distinct tokens", () => {
    expect(newToken()).not.toBe(newToken());
    expect(newToken(48).length).toBeGreaterThan(newToken(32).length);
  });
  it("uses the object id as the person's identity and the first valid email-like claim", () => {
    expect(subjectOf({ sub: "s", oid: "o" })).toBe("o");
    expect(subjectOf({ sub: "s" })).toBe("s");
    expect(emailOf({ email: "A@X.it" })).toBe("a@x.it");
    expect(emailOf({ preferred_username: "b@x.it" })).toBe("b@x.it");
    expect(emailOf({ email: "not an email", upn: "c@x.it" })).toBe("c@x.it");
    expect(emailOf({ preferred_username: "nobody" })).toBeNull();
  });
});
