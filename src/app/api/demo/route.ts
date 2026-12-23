import { NextResponse } from "next/server";
import { getDemoPasswordForClient } from "@/lib/demo-server";

export const dynamic = "force-dynamic";

/**
 * Demo login help for the login screen. 404 when demo mode is off, so production reveals nothing.
 *
 * Access: public (the login screen calls it before sign-in).
 * Returns: 200 { password } while demo mode is on.
 * Errors: 404 { error: "Not found" } when demo mode is off.
 */
export async function GET() {
  const password = getDemoPasswordForClient();
  if (!password) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ password });
}
