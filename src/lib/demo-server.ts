import { DEMO_MODE } from "@/lib/demo";

/**
 * Server-side side of demo mode (see demo.ts for the flag): the password of the seeded accounts and what the login
 * screen may show of it.
 */

/** Password given to the seeded demo accounts in development when SEED_DEMO_PASSWORD is not set. */
const DEV_DEFAULT_PASSWORD = "password123";

/**
 * Password of the seeded demo accounts: SEED_DEMO_PASSWORD, or a well-known default outside production.
 * In production there is no default: an empty string means "not configured".
 */
export function getSeedPassword(): string {
  return process.env.SEED_DEMO_PASSWORD ?? (process.env.NODE_ENV === "production" ? "" : DEV_DEFAULT_PASSWORD);
}

/** The password shown to the demo login screen, or null when demo mode is off. */
export function getDemoPasswordForClient(): string | null {
  if (!DEMO_MODE) return null;
  return getSeedPassword() || null;
}
