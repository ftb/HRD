import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, readSession } from "@/lib/session";
import { endSessionBySid } from "@/lib/sessions";

/** Ends this session on the server (not just the cookie), so a copy of the cookie stops working too. */
export async function POST(req: NextRequest) {
  const session = readSession(req);
  if (session) await endSessionBySid(session.sid).catch((err) => console.error("Logout failed:", err));
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
