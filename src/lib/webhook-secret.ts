import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/**
 * The signing secrets of outgoing webhooks must be readable again (to sign), so they cannot be stored as a hash. They are
 * encrypted with AES-256-GCM; the key is derived from SESSION_SECRET (so a database copy alone does not reveal them).
 * Rotation works like the sessions: SESSION_SECRET_PREVIOUS still decrypts, and a secret is re-encrypted the next time it is saved.
 */

const DEV_FALLBACK = "talentforge-development-only-webhook-secret-key";
const PREFIX = "v1";

function secrets(): string[] {
  const current = process.env.SESSION_SECRET;
  if (!current || current.length < 32) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET (at least 32 characters) must be set in production");
    return [DEV_FALLBACK]; // development: a fixed key, so secrets survive a restart of the dev server
  }
  const previous = (process.env.SESSION_SECRET_PREVIOUS ?? "").split(",").map((s) => s.trim()).filter((s) => s.length >= 32);
  return [current, ...previous];
}

const keyFrom = (secret: string) => createHmac("sha256", secret).update("hrd-webhook-secret-v1").digest();

/** Encrypts a webhook secret for storage: `v1.<iv>.<tag>.<data>` (base64url). */
export function encryptWebhookSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secrets()[0]), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [PREFIX, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** The secret stored by encryptWebhookSecret, or null when it cannot be decrypted with the current or previous secrets. */
export function decryptWebhookSecret(stored: string): string | null {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== PREFIX || !iv || !tag || !data) return null;
  for (const secret of secrets()) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    } catch {
      // wrong key: try the next one
    }
  }
  return null;
}
