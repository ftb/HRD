import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, readSession, SESSION_COOKIE, setSessionCookie } from "@/lib/session";

const SECRET = process.env.SESSION_SECRET!;

function tokenFor(data: object, secret = SECRET): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function requestWith(token?: string): NextRequest {
  return new NextRequest("http://localhost/api/x", {
    headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
  });
}

const SID = "a-random-session-id-0123456789";
const future = () => Math.floor(Date.now() / 1000) + 3600;

describe("session cookie", () => {
  it("round-trips: what setSessionCookie writes, readSession accepts", () => {
    const res = NextResponse.json({});
    setSessionCookie(res, 42, "manager", SID);
    const cookie = res.cookies.get(SESSION_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("lax");
    const session = readSession(requestWith(cookie.value));
    expect(session).toMatchObject({ uid: 42, role: "manager", sid: SID });
  });

  it("a cookie without a session id (issued before sessions were kept on the server) is not accepted", () => {
    expect(readSession(requestWith(tokenFor({ uid: 1, role: "employee", exp: future() })))).toBeNull();
    expect(readSession(requestWith(tokenFor({ uid: 1, role: "employee", sid: "short", exp: future() })))).toBeNull();
    expect(readSession(requestWith(tokenFor({ uid: 1, role: "employee", sid: 12345678901234567, exp: future() })))).toBeNull();
  });

  it("has no session without a cookie", () => {
    expect(readSession(requestWith())).toBeNull();
  });

  it("accepts a correctly signed token", () => {
    expect(readSession(requestWith(tokenFor({ uid: 1, role: "employee", sid: SID, exp: future() })))).toMatchObject({ uid: 1 });
  });

  it("rejects a token signed with another secret", () => {
    const forged = tokenFor({ uid: 1, role: "administrator", sid: SID, exp: future() }, "a-different-secret-a-different-secret-12");
    expect(readSession(requestWith(forged))).toBeNull();
  });

  it("rejects a payload edited after signing (role escalation)", () => {
    const good = tokenFor({ uid: 1, role: "employee", sid: SID, exp: future() });
    const sig = good.split(".")[1];
    const evil = Buffer.from(JSON.stringify({ uid: 1, role: "administrator", sid: SID, exp: future() })).toString("base64url");
    expect(readSession(requestWith(`${evil}.${sig}`))).toBeNull();
  });

  it("rejects an expired token", () => {
    const expired = tokenFor({ uid: 1, role: "employee", sid: SID, exp: Math.floor(Date.now() / 1000) - 10 });
    expect(readSession(requestWith(expired))).toBeNull();
  });

  it.each([
    ["garbage", "not-a-token"],
    ["no signature", "abc."],
    ["extra segment", "a.b.c"],
    ["empty", ""],
  ])("rejects a malformed token (%s)", (_label, token) => {
    expect(readSession(requestWith(token))).toBeNull();
  });

  it("rejects a signed token with the wrong field types", () => {
    expect(readSession(requestWith(tokenFor({ uid: "1", role: "employee", sid: SID, exp: future() })))).toBeNull();
    expect(readSession(requestWith(tokenFor({ uid: 1, role: 5, sid: SID, exp: future() })))).toBeNull();
    expect(readSession(requestWith(tokenFor({ uid: 1, role: "employee", sid: SID })))).toBeNull();
  });

  it("clearSessionCookie expires the cookie", () => {
    const res = NextResponse.json({});
    clearSessionCookie(res);
    const cookie = res.cookies.get(SESSION_COOKIE)!;
    expect(cookie.value).toBe("");
    expect(cookie.maxAge).toBe(0);
  });
});
