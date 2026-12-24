import { NextRequest, NextResponse } from "next/server";
import { isPrivilegedRole, requireSession } from "@/lib/auth-check";
import { logger } from "@/lib/logger";
import { loadFeatures, loadTalentPeople } from "@/lib/talent";

/**
 * The people with their talent ratings, for the 9-box and the flight-risk list.
 * HR and administrators see everybody; a manager sees the direct reports; an employee gets 403.
 */
/**
 * GET /api/talent — the people with their talent ratings (9-box and flight risk).
 *
 * Access: administrators, HR and HR Development see everybody (`scope` "all"); a manager sees the direct reports
 * (`scope` "team"); employees get 403.
 * Effects: none.
 * Returns: 200, `{ scope, features, people }`. `features` tells which optional parts (pools, succession) are on;
 * managers always get both as false.
 * Errors: 401 not signed in; 403 employee; 500 unexpected failure.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    if (session.role !== "manager" && !isPrivilegedRole(session.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const people = await loadTalentPeople(isPrivilegedRole(session.role) ? { kind: "all" } : { kind: "team", managerId: session.uid });
    // The optional parts are HR's: a manager is never told about them.
    const features = isPrivilegedRole(session.role) ? await loadFeatures() : { pools: false, succession: false };
    return NextResponse.json({ scope: isPrivilegedRole(session.role) ? "all" : "team", features, people });
  } catch (error) {
    logger.error("Error loading talent overview", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
