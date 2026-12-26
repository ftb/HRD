import { describe, expect, it } from "vitest";
import { API_KEY_PREFIX, API_SCOPES, MAX_API_KEY_DAYS, apiKeyPrefix, apiKeyStatus, apiRatePolicy, checkNewApiKey, generateApiKey, hashApiKey, parseScopes } from "@/lib/api-keys";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, pageOf, parsePage } from "@/lib/api-v1";

const NOW = Date.parse("2026-12-25T10:00:00Z");

describe("key generation", () => {
  it("makes a long random key with the recognisable prefix, and never the same twice", () => {
    const a = generateApiKey();
    expect(a.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(a).toHaveLength(4 + 43);
    expect(generateApiKey()).not.toBe(a);
  });
  it("stores a SHA-256, and shows only the first 12 characters", () => {
    const k = generateApiKey();
    expect(hashApiKey(k)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey(k)).toBe(hashApiKey(k));
    expect(hashApiKey(k)).not.toBe(hashApiKey(k + "x"));
    expect(apiKeyPrefix(k)).toBe(k.slice(0, 12));
  });
});

describe("scopes", () => {
  it("reads a stored list and drops what is not a scope", () => {
    expect(parseScopes("employees:read, plans:read")).toEqual(["employees:read", "plans:read"]);
    expect(parseScopes("employees:read,old:scope,")).toEqual(["employees:read"]);
    expect(parseScopes("")).toEqual([]);
  });
});

describe("status", () => {
  it("is revoked before expired, and expired exactly at the expiry", () => {
    expect(apiKeyStatus({ revokedAt: null, expiresAt: null }, NOW)).toBe("active");
    expect(apiKeyStatus({ revokedAt: null, expiresAt: NOW + 1 }, NOW)).toBe("active");
    expect(apiKeyStatus({ revokedAt: null, expiresAt: NOW }, NOW)).toBe("expired");
    expect(apiKeyStatus({ revokedAt: NOW - 5, expiresAt: NOW - 1 }, NOW)).toBe("revoked");
  });
});

describe("checkNewApiKey", () => {
  const ok = { name: "  BI  ", scopes: ["plans:read", "employees:read"] };
  it("accepts a name and scopes, trims the name and orders the scopes", () => {
    expect(checkNewApiKey(ok, NOW)).toEqual({ name: "BI", scopes: ["employees:read", "plans:read"], expiresAt: null });
  });
  it("refuses a missing or long name", () => {
    expect(checkNewApiKey({ ...ok, name: " " }, NOW)).toEqual({ problem: "name_required" });
    expect(checkNewApiKey({ ...ok, name: "x".repeat(121) }, NOW)).toEqual({ problem: "name_too_long" });
    expect(checkNewApiKey({ scopes: ok.scopes }, NOW)).toEqual({ problem: "name_required" });
  });
  it("needs at least one valid scope", () => {
    expect(checkNewApiKey({ name: "a", scopes: [] }, NOW)).toEqual({ problem: "scopes_required" });
    expect(checkNewApiKey({ name: "a" }, NOW)).toEqual({ problem: "scopes_required" });
    expect(checkNewApiKey({ name: "a", scopes: ["plans:write"] }, NOW)).toEqual({ problem: "scope_invalid" });
    expect(checkNewApiKey({ name: "a", scopes: [...API_SCOPES, "x"] }, NOW)).toEqual({ problem: "scope_invalid" });
  });
  it("takes a future day as the end of that day, UTC", () => {
    expect(checkNewApiKey({ ...ok, expiresOn: "2027-01-31" }, NOW)).toMatchObject({ expiresAt: Date.parse("2027-01-31T23:59:59.999Z") });
    expect(checkNewApiKey({ ...ok, expiresOn: "" }, NOW)).toMatchObject({ expiresAt: null });
  });
  it("refuses a past, impossible, malformed or too distant day", () => {
    for (const expiresOn of ["2026-12-24", "2027-02-30", "31/01/2027", "2027-1-1", 20270101]) {
      expect(checkNewApiKey({ ...ok, expiresOn }, NOW)).toEqual({ problem: "expiry_invalid" });
    }
    const far = new Date(NOW + (MAX_API_KEY_DAYS + 2) * 86_400_000).toISOString().slice(0, 10);
    expect(checkNewApiKey({ ...ok, expiresOn: far }, NOW)).toEqual({ problem: "expiry_invalid" });
  });
});

describe("rate policy", () => {
  it("is 600 a minute unless configured with a sensible number", () => {
    expect(apiRatePolicy({})).toEqual({ max: 600, lockMs: 60_000 });
    expect(apiRatePolicy({ API_RATE_LIMIT_PER_MINUTE: "30" })).toEqual({ max: 30, lockMs: 60_000 });
    for (const v of ["0", "-5", "abc", "1.5"]) expect(apiRatePolicy({ API_RATE_LIMIT_PER_MINUTE: v }).max).toBe(600);
  });
});

describe("paging", () => {
  const q = (s: string) => new URLSearchParams(s);
  it("defaults to 50 from the start", () => {
    expect(parsePage(q(""))).toEqual({ limit: DEFAULT_PAGE_SIZE, after: 0 });
    expect(parsePage(q("limit=200&after=7"))).toEqual({ limit: 200, after: 7 });
  });
  it("refuses limits and cursors that are not whole numbers in range", () => {
    for (const s of ["limit=0", `limit=${MAX_PAGE_SIZE + 1}`, "limit=abc", "limit=-1", "limit=1.5"]) expect(parsePage(q(s))).toEqual({ problem: "limit_invalid" });
    for (const s of ["after=0", "after=-3", "after=x"]) expect(parsePage(q(s))).toEqual({ problem: "after_invalid" });
  });
  it("tells where the next page starts only when there is one", () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(pageOf(rows, 2)).toEqual({ data: [{ id: 1 }, { id: 2 }], page: { limit: 2, nextAfter: 2 } });
    expect(pageOf(rows, 3)).toEqual({ data: rows, page: { limit: 3, nextAfter: null } });
    expect(pageOf([], 5)).toEqual({ data: [], page: { limit: 5, nextAfter: null } });
  });
});
