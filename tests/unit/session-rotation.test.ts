import { afterEach, describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { readSession, SESSION_COOKIE, setSessionCookie } from "@/lib/session";

const OLD = "old-secret-old-secret-old-secret-0001";
const NEW = "new-secret-new-secret-new-secret-0002";
const OTHER = "other-secret-other-secret-other-0003";
const SID = "a-random-session-id-0123456789";

const saved = { secret: process.env.SESSION_SECRET, previous: process.env.SESSION_SECRET_PREVIOUS };
afterEach(() => {
  process.env.SESSION_SECRET = saved.secret;
  if (saved.previous === undefined) delete process.env.SESSION_SECRET_PREVIOUS;
  else process.env.SESSION_SECRET_PREVIOUS = saved.previous;
});

function issueWith(secret: string): string {
  process.env.SESSION_SECRET = secret;
  const res = NextResponse.json({});
  setSessionCookie(res, 7, "manager", SID);
  return res.cookies.get(SESSION_COOKIE)!.value;
}
const read = (token: string) =>
  readSession(new NextRequest("http://localhost/api/x", { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));

describe("session secret rotation", () => {
  it("after the secret changes, the old one stops working unless it is listed as previous", () => {
    const token = issueWith(OLD);
    process.env.SESSION_SECRET = NEW;
    delete process.env.SESSION_SECRET_PREVIOUS;
    expect(read(token)).toBeNull();
  });

  it("keeps everybody signed in while the old secret is listed as previous", () => {
    const token = issueWith(OLD);
    process.env.SESSION_SECRET = NEW;
    process.env.SESSION_SECRET_PREVIOUS = OLD;
    expect(read(token)).toMatchObject({ uid: 7, role: "manager", sid: SID });
  });

  it("new cookies are signed with the new secret only", () => {
    const oldCookie = issueWith(OLD);
    const fresh = issueWith(NEW);
    process.env.SESSION_SECRET = NEW;
    process.env.SESSION_SECRET_PREVIOUS = OLD;
    expect(read(fresh)).not.toBeNull();
    // once the previous secret is removed, the fresh cookie still works and the old one does not
    delete process.env.SESSION_SECRET_PREVIOUS;
    expect(read(fresh)).not.toBeNull();
    expect(read(oldCookie)).toBeNull();
  });

  it("several previous secrets can be listed; unlisted or too short ones are never accepted", () => {
    const a = issueWith(OLD);
    const b = issueWith(OTHER);
    process.env.SESSION_SECRET = NEW;
    process.env.SESSION_SECRET_PREVIOUS = ` ${OLD} , ${OTHER} , short`;
    expect(read(a)).not.toBeNull();
    expect(read(b)).not.toBeNull();
    process.env.SESSION_SECRET_PREVIOUS = "short";
    expect(read(a)).toBeNull();
  });

  it("a tampered cookie is refused whichever secrets are configured", () => {
    const token = issueWith(OLD);
    process.env.SESSION_SECRET = NEW;
    process.env.SESSION_SECRET_PREVIOUS = OLD;
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: 1, role: "administrator", sid: SID, exp: 9999999999 })).toString("base64url");
    expect(read(`${forged}.${sig}`)).toBeNull();
    expect(read(`${payload}.${sig.slice(0, -2)}xx`)).toBeNull();
  });
});
