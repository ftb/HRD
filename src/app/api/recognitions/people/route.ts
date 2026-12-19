import { NextRequest, NextResponse } from "next/server";
import { and, asc, isNull, like, ne } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { requireModule } from "@/lib/modules-db";

/** Colleagues to recognise: ?q= searches active people by name (at least 2 letters, 20 at most). Only names and titles, never contact details. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const off = await requireModule("recognitions");
    if (off) return off;
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
    if (q.length < 2) return NextResponse.json([]);
    const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
    const rows = await db
      .select({ id: employees.id, name: employees.name, title: employees.title })
      .from(employees)
      .where(and(like(employees.name, `%${escaped}%`), isNull(employees.deactivatedAt), ne(employees.id, auth.session.uid)))
      .orderBy(asc(employees.name))
      .limit(20);
    return NextResponse.json(rows);
  } catch (error) {
    logger.error("Error searching people to recognise", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
