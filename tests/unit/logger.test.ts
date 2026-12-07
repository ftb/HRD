import { describe, expect, it } from "vitest";
import { formatLine, logFormat, logLevel, serializeError } from "@/lib/logger";
import { requestIdFrom } from "@/lib/request-id";

describe("logger", () => {
  const at = new Date("2026-12-05T10:00:00.000Z");

  it("writes one JSON object per line with time, level, msg and instance", () => {
    const line = formatLine("info", "Cleanup", { sessions: 3 }, "json", at);
    expect(line).not.toContain("\n");
    const o = JSON.parse(line);
    expect(o).toMatchObject({ time: "2026-12-05T10:00:00.000Z", level: "info", msg: "Cleanup", sessions: 3 });
    expect(typeof o.instance).toBe("string");
  });

  it("does not let a field overwrite the fixed keys", () => {
    const o = JSON.parse(formatLine("error", "real", { level: "debug", msg: "forged", time: "x" }, "json", at));
    expect(o.level).toBe("error");
    expect(o.msg).toBe("real");
    expect(o.time).toBe("2026-12-05T10:00:00.000Z");
  });

  it("hides anything that looks like a secret, at any depth", () => {
    const o = JSON.parse(formatLine("info", "x", { password: "p", nested: { clientSecret: "s", Authorization: "Bearer a", ok: 1 }, list: [{ token: "t" }] }, "json", at));
    expect(o.password).toBe("[hidden]");
    expect(o.nested).toEqual({ clientSecret: "[hidden]", Authorization: "[hidden]", ok: 1 });
    expect(o.list).toEqual([{ token: "[hidden]" }]);
    expect(JSON.stringify(o)).not.toMatch(/Bearer|"p"/);
  });

  it("keeps an error's name, message, code and stack top, never the SQL", () => {
    const err = Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY", errno: 1062, sql: "insert into employees (password) values ('secret-value')" });
    const out = serializeError(err);
    expect(out).toMatchObject({ name: "Error", message: "Duplicate entry", code: "ER_DUP_ENTRY", errno: 1062 });
    expect(JSON.stringify(out)).not.toContain("secret-value");
    expect((out.stack as string).split("\n").length).toBeLessThanOrEqual(8);
  });

  it("cuts the bound values Drizzle appends to a failed query", () => {
    const out = serializeError(new Error("Failed query: insert into employees (email) values (?)\nparams: ana@example.com"));
    expect(JSON.stringify(out)).not.toContain("ana@example.com");
    expect(out.message).toContain("Failed query");
  });

  it("copes with something that is not an Error", () => {
    expect(serializeError("boom")).toEqual({ message: "boom" });
  });

  it("is readable in text format", () => {
    expect(formatLine("warn", "Careful", { a: 1 }, "text", at)).toBe('2026-12-05T10:00:00.000Z WARN  Careful {"a":1}');
  });

  it("chooses format and level from the environment, with safe defaults", () => {
    expect(logFormat({ NODE_ENV: "production" })).toBe("json");
    expect(logFormat({ NODE_ENV: "development" })).toBe("text");
    expect(logFormat({ NODE_ENV: "production", LOG_FORMAT: "text" })).toBe("text");
    expect(logLevel({})).toBe("info");
    expect(logLevel({ LOG_LEVEL: "WARN" })).toBe("warn");
    expect(logLevel({ LOG_LEVEL: "verbose" })).toBe("info");
  });
});

describe("request id", () => {
  it("keeps a plain id from the load balancer", () => {
    expect(requestIdFrom("abc123-DEF_456.7")).toBe("abc123-DEF_456.7");
  });
  it("replaces anything else with a fresh one", () => {
    for (const bad of [null, "", "short", "has space in it 123", "line\nbreak12345", "x".repeat(65)]) {
      const id = requestIdFrom(bad);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});
