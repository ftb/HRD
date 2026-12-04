import { afterEach, describe, expect, it } from "vitest";
import { getClientIp } from "@/lib/client-ip";

const env = process.env as Record<string, string | undefined>;
const original = { ...env };
afterEach(() => {
  for (const k of ["CLIENT_IP_HEADER", "TRUSTED_PROXY_HOPS", "NODE_ENV"]) {
    if (original[k] === undefined) delete env[k];
    else env[k] = original[k];
  }
});

const h = (init: Record<string, string>) => new Headers(init);

describe("client IP", () => {
  it("reads X-Forwarded-For from the right, where the trusted proxy wrote it", () => {
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("with two proxies in front, takes the second entry from the right", () => {
    env.TRUSTED_PROXY_HOPS = "2";
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.9, 10.0.0.2" }))).toBe("203.0.113.9");
    expect(getClientIp(h({ "x-forwarded-for": "10.0.0.2" }))).toBeNull(); // fewer entries than proxies
  });

  it("uses the header named by CLIENT_IP_HEADER as it is", () => {
    env.CLIENT_IP_HEADER = "cf-connecting-ip";
    expect(getClientIp(h({ "cf-connecting-ip": "2001:db8::1", "x-forwarded-for": "1.2.3.4" }))).toBe("2001:db8::1");
  });

  it("returns null for a missing or malformed address instead of a shared value", () => {
    expect(getClientIp(h({}))).toBeNull();
    expect(getClientIp(h({ "x-forwarded-for": "not-an-ip" }))).toBeNull();
    expect(getClientIp(h({ "x-forwarded-for": "1.2.3.4, <script>" }))).toBeNull();
    expect(getClientIp(h({ "x-forwarded-for": "" }))).toBeNull();
  });

  it("in production the limit stays off until CLIENT_IP_HEADER is set", () => {
    env.NODE_ENV = "production";
    delete env.CLIENT_IP_HEADER;
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9" }))).toBeNull();
    env.CLIENT_IP_HEADER = "x-forwarded-for";
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });
});
