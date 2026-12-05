import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { databaseUrl, isLocalDatabase, poolSize, sslOptions } from "@/db/connection-options.mjs";

describe("database TLS", () => {
  it("is off by default", () => {
    expect(sslOptions({})).toBeUndefined();
    for (const v of ["off", "OFF", "false", "0", ""]) expect(sslOptions({ DATABASE_SSL: v })).toBeUndefined();
  });

  it("'on' checks the server certificate", () => {
    expect(sslOptions({ DATABASE_SSL: "on" })).toEqual({ rejectUnauthorized: true });
    expect(sslOptions({ DATABASE_SSL: "true" })).toEqual({ rejectUnauthorized: true });
  });

  it("'on' with DATABASE_SSL_CA_FILE trusts that authority", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hrd-ca-")), "ca.pem");
    fs.writeFileSync(file, "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n");
    expect(sslOptions({ DATABASE_SSL: "on", DATABASE_SSL_CA_FILE: file })).toEqual({
      rejectUnauthorized: true,
      ca: "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n",
    });
    expect(() => sslOptions({ DATABASE_SSL: "on", DATABASE_SSL_CA_FILE: "/nonexistent/ca.pem" })).toThrow();
  });

  it("'no-verify' encrypts without checking the certificate", () => {
    expect(sslOptions({ DATABASE_SSL: "no-verify" })).toEqual({ rejectUnauthorized: false });
  });

  it("refuses a value it does not know instead of silently running unencrypted", () => {
    expect(() => sslOptions({ DATABASE_SSL: "require" })).toThrow(/DATABASE_SSL/);
  });
});

describe("pool size and url", () => {
  it("defaults to 10 and accepts 1-100", () => {
    expect(poolSize({})).toBe(10);
    expect(poolSize({ DB_POOL_SIZE: "25" })).toBe(25);
    for (const bad of ["0", "-3", "101", "abc", "2.5x", ""]) expect(poolSize({ DB_POOL_SIZE: bad })).toBe(10);
  });

  it("uses DATABASE_URL, or the development default", () => {
    expect(databaseUrl({ DATABASE_URL: "mysql://u:p@db.internal:3306/hr" })).toBe("mysql://u:p@db.internal:3306/hr");
    expect(databaseUrl({})).toContain("127.0.0.1");
  });

  it("knows a local database", () => {
    expect(isLocalDatabase("mysql://u:p@127.0.0.1:3306/x")).toBe(true);
    expect(isLocalDatabase("mysql://u:p@localhost/x")).toBe(true);
    expect(isLocalDatabase("mysql://u:p@db.internal/x")).toBe(false);
    expect(isLocalDatabase("garbage")).toBe(false);
  });
});
