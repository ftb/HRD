import { describe, expect, it } from "vitest";
import { configuredOrigins, isCrossSiteWrite, type CsrfContext } from "@/lib/csrf";

const base: CsrfContext = {
  method: "POST",
  origin: null,
  secFetchSite: null,
  host: "hr.example.it",
  allowedOrigins: [],
};
const refused = (over: Partial<CsrfContext>) => isCrossSiteWrite({ ...base, ...over });

describe("cross-site write check", () => {
  it("never refuses reads", () => {
    for (const method of ["GET", "HEAD", "OPTIONS", "get"]) {
      expect(refused({ method, origin: "https://evil.example", secFetchSite: "cross-site" })).toBe(false);
    }
  });

  it("refuses writes from another origin, for every writing method", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(refused({ method, origin: "https://evil.example" })).toBe(true);
    }
  });

  it("accepts the site's own origin (same host as the request), http or https", () => {
    expect(refused({ origin: "https://hr.example.it" })).toBe(false);
    expect(refused({ origin: "http://hr.example.it" })).toBe(false);
    expect(refused({ origin: "https://HR.example.it" })).toBe(false);
    expect(refused({ origin: "http://localhost:3000", host: "localhost:3000" })).toBe(false);
  });

  it("is not fooled by look-alike hosts, other ports or sibling subdomains", () => {
    expect(refused({ origin: "https://hr.example.it.evil.example" })).toBe(true);
    expect(refused({ origin: "https://evil-hr.example.it" })).toBe(true);
    expect(refused({ origin: "https://other.example.it" })).toBe(true);
    expect(refused({ origin: "http://localhost:4000", host: "localhost:3000" })).toBe(true);
  });

  it("accepts the configured public address even when a proxy rewrites the Host header", () => {
    const ctx = { host: "app-internal:3000", allowedOrigins: ["https://hr.example.it"] };
    expect(refused({ ...ctx, origin: "https://hr.example.it" })).toBe(false);
    expect(refused({ ...ctx, origin: "https://evil.example" })).toBe(true);
    expect(refused({ host: "app-internal:3000", origin: "https://hr.example.it" })).toBe(true); // not configured
  });

  it("refuses an opaque or malformed Origin", () => {
    expect(refused({ origin: "null" })).toBe(true);
    expect(refused({ origin: "not a url" })).toBe(true);
    expect(refused({ origin: "" })).toBe(true);
  });

  it("without Origin, trusts only a browser that says the request is same-origin", () => {
    expect(refused({ secFetchSite: "same-origin" })).toBe(false);
    expect(refused({ secFetchSite: "none" })).toBe(false);
    expect(refused({ secFetchSite: "cross-site" })).toBe(true);
    expect(refused({ secFetchSite: "same-site" })).toBe(true);
  });

  it("lets clients that are not browsers through (no Origin, no Sec-Fetch-Site)", () => {
    expect(refused({})).toBe(false);
  });

  it("an allowed origin does not need to match the Host", () => {
    expect(refused({ origin: "https://hr.example.it", host: null, allowedOrigins: ["https://hr.example.it"] })).toBe(false);
  });
});

describe("configuredOrigins", () => {
  it("reads APP_BASE_URL and ALLOWED_ORIGINS, normalised", () => {
    expect(
      configuredOrigins({ APP_BASE_URL: "https://hr.example.it/path/", ALLOWED_ORIGINS: " https://a.example.it , http://b.example.it:8080 ,, nonsense" })
    ).toEqual(["https://hr.example.it", "https://a.example.it", "http://b.example.it:8080"]);
    expect(configuredOrigins({})).toEqual([]);
  });
});
