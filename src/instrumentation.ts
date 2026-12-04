// Runs once when the server starts. Starts the daily archiving of the old audit log entries.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startAuditArchiver } = await import("@/lib/audit-retention");
  startAuditArchiver();
}
