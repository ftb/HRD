import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const PREFIX = "scrypt";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export function isHashed(stored: string): boolean {
  return stored.startsWith(`${PREFIX}$`);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${PREFIX}$${salt.toString("base64")}$${key.toString("base64")}`;
}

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
