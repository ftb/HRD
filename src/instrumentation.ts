// Runs once when the server starts: a check of the sign-in settings, the daily archiving of old audit entries and the hourly cleanup of expired rows.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startAuditArchiver } = await import("@/lib/audit-retention");
  const { startCleanup } = await import("@/lib/maintenance");
  const { authConfigProblems } = await import("@/lib/auth-mode");
  for (const problem of authConfigProblems()) console.error(`Sign-in configuration: ${problem}`);
  startAuditArchiver();
  startCleanup();
}
