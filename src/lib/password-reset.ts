import { createHash } from "node:crypto";

/** A recovery link works for one hour. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Only this hash is stored; the token itself exists in the email and nowhere else. */
export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
