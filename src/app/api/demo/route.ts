import { NextResponse } from "next/server";
import { getDemoPasswordForClient } from "@/lib/demo-server";

export const dynamic = "force-dynamic";

/** Demo login help for the login screen. 404 when demo mode is off, so production reveals nothing. */
export async function GET() {
  const password = getDemoPasswordForClient();
  if (!password) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ password });
}
