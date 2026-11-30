/**
 * Demo mode shows one-click demo personas and prefilled credentials on the login screen.
 * It is on in development and off in production unless NEXT_PUBLIC_DEMO_MODE=true is set at build time.
 */
export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true" || process.env.NODE_ENV !== "production";

/** Password given to the seeded demo accounts in development. Never used when DEMO_MODE is off. */
export const DEMO_PASSWORD = "password123";
