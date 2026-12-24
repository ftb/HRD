import { sql } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { logger } from "@/lib/logger";

/**
 * Settings key that holds the time (ms since epoch) of the last SCIM request.
 */
export const SCIM_CONTACT_KEY = "scim_last_contact";
const MINUTE = 60 * 1000;

/**
 * Records that the identity provider just called SCIM, for the status page. Kept in the settings table so that every
 * instance agrees. One statement that rewrites the value only when the stored one is more than a minute old: the
 * provider calls many times a minute during a big sync and this must stay cheap (no write, no waiting for a lock).
 */
export async function touchScimContact(now: number = Date.now()): Promise<void> {
  try {
    await db
      .insert(systemSettings)
      .values({ key: SCIM_CONTACT_KEY, value: String(now), description: "Last request from the identity provider (SCIM)" })
      .onDuplicateKeyUpdate({
        set: { value: sql`IF(CAST(${systemSettings.value} AS UNSIGNED) < ${now - MINUTE}, ${String(now)}, ${systemSettings.value})` },
      });
  } catch (err) {
    logger.error("Could not record the last SCIM contact", err);
  }
}
