import { describe, expect, it } from "vitest";
import { hashPassword, isHashed, matchesLegacyPlaintext, verifyPassword } from "@/lib/password";

describe("password hashing", () => {
  it("hashes to the scrypt format and never stores the plaintext", async () => {
    const hash = await hashPassword("correct horse");
    expect(isHashed(hash)).toBe(true);
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(hash).not.toContain("correct horse");
  });

  it("uses a fresh salt each time", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("verifies the right password and rejects the wrong one", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("correct horse ", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("rejects a stored value that is not a hash, even if it equals the input", async () => {
    expect(await verifyPassword("password123", "password123")).toBe(false);
  });

  it("rejects malformed hashes without throwing", async () => {
    expect(await verifyPassword("x", "scrypt$")).toBe(false);
    expect(await verifyPassword("x", "scrypt$abc")).toBe(false);
  });
});

describe("legacy plaintext migration helper", () => {
  it("matches only an unhashed stored value", async () => {
    expect(matchesLegacyPlaintext("password123", "password123")).toBe(true);
    expect(matchesLegacyPlaintext("password124", "password123")).toBe(false);
    expect(matchesLegacyPlaintext("x", await hashPassword("x"))).toBe(false);
  });
});
