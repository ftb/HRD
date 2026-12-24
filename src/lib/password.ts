import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with scrypt (node:crypto, no extra dependency). A stored password is `scrypt$<salt>$<key>` in base64;
 * anything else is a legacy plaintext value, which verifyPassword never accepts (see matchesLegacyPlaintext).
 */

const KEY_LENGTH = 64;
const PREFIX = "scrypt";

// scrypt of the password with the salt, as a promise (64-byte key).
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** True when the stored value is in the hash format (a legacy plaintext password is not). */
export function isHashed(stored: string): boolean {
  return stored.startsWith(`${PREFIX}$`);
}

/** Hash of a password with a fresh random 16-byte salt, in the stored format. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${PREFIX}$${salt.toString("base64")}$${key.toString("base64")}`;
}

/** True when `password` matches the stored hash; compared in constant time. A value not in the hash format never matches. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isHashed(stored)) return false;

  const [, saltB64, keyB64] = stored.split("$");
  if (!saltB64 || !keyB64) return false;

  const expected = Buffer.from(keyB64, "base64");
  const actual = await derive(password, Buffer.from(saltB64, "base64"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Migration helper for rows created before hashing was introduced: compares a
 * legacy plaintext value in constant time. Callers must re-hash on success.
 */
export function matchesLegacyPlaintext(password: string, stored: string): boolean {
  if (isHashed(stored)) return false;
  const a = createHash("sha256").update(password).digest();
  const b = createHash("sha256").update(stored).digest();
  return timingSafeEqual(a, b);
}
