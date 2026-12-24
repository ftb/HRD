/**
 * The administrators' on/off switch for the AI summaries, kept in the system settings (key `ai_enabled`).
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { AI_ENABLED_KEY } from "@/lib/ai-config";

/** Whether an administrator has switched the AI summaries on. Off when the setting is missing. */
export async function isAiEnabled(): Promise<boolean> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, AI_ENABLED_KEY));
  return row?.value === "true";
}
