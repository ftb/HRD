import { describe, expect, it } from "vitest";
import { SCIM_STALE_AFTER_MS, scimHealth } from "@/lib/sso-status";

describe("scimHealth", () => {
  const now = Date.UTC(2026, 11, 16, 12, 0, 0);

  it("is off when no SCIM token is configured, whatever was recorded before", () => {
    expect(scimHealth(false, null, now)).toBe("off");
    expect(scimHealth(false, now, now)).toBe("off");
  });

  it("waits for the first call of the provider", () => {
    expect(scimHealth(true, null, now)).toBe("waiting");
  });

  it("is ok while the provider calls at least once a day, stale after that", () => {
    expect(scimHealth(true, now - 40 * 60 * 1000, now)).toBe("ok");
    expect(scimHealth(true, now - SCIM_STALE_AFTER_MS, now)).toBe("ok");
    expect(scimHealth(true, now - SCIM_STALE_AFTER_MS - 1, now)).toBe("stale");
  });
});
