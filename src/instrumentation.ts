// Runs once when the server starts: the daily archiving of old audit entries and the hourly cleanup of expired rows.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startAuditArchiver } = await import("@/lib/audit-retention");
  const { startCleanup } = await import("@/lib/maintenance");
  startAuditArchiver();
  startCleanup();
}
