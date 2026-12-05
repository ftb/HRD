export const dynamic = "force-dynamic";

/**
 * Liveness: the process is up and serving. It does not touch the database, so a database outage does not make the
 * orchestrator restart every instance (restarting cannot fix it). Readiness, which does check the database, is /api/health.
 */
export function GET() {
  return Response.json({ ok: true });
}
