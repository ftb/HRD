// Runs once when the server starts: a check of the sign-in settings, the daily archiving of old audit entries and the hourly cleanup of expired rows and, every three hours, the reminders about plans and, every ten minutes, a check whether the summary emails are due and, every minute, the delivery of outgoing webhooks.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logger } = await import("@/lib/logger");
  const { startAuditArchiver } = await import("@/lib/audit-retention");
  const { startCleanup } = await import("@/lib/maintenance");
  const { startNotifier } = await import("@/lib/notifications");
  const { startWebhookDelivery } = await import("@/lib/webhook-delivery");
  const { startDigest } = await import("@/lib/digest");
  const { authConfigProblems } = await import("@/lib/auth-mode");
  for (const problem of authConfigProblems()) logger.error("Sign-in configuration problem", undefined, { problem });
  startAuditArchiver();
  startCleanup();
  startNotifier();
  startDigest();
  startWebhookDelivery();
}
