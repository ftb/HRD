/**
 * Demo mode shows one-click demo personas and prefilled credentials on the login screen.
 * It is on in development and off in production unless NEXT_PUBLIC_DEMO_MODE=true is set at build time.
 * The demo password itself is not in this file: the client gets it from GET /api/demo, which answers
 * only while demo mode is on.
 */
export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true" || process.env.NODE_ENV !== "production";
