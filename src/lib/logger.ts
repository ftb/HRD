import { hostname } from "node:os";

/**
 * Server log: one line per event on stdout, which is where containers and log shippers (Loki, ELK, CloudWatch,
 * Azure Monitor...) read it.
 *
 *   LOG_FORMAT=json|text   json (default in production): one JSON object per line; text (default otherwise): readable
 *   LOG_LEVEL=debug|info|warn|error   default info
 *
 * A line has `time`, `level`, `msg`, `instance` (which of the running copies wrote it: HOSTNAME, so six instances
 * can be told apart) and the fields given. Errors carry name, message, code and the top of the stack, never the SQL
 * text or values. Fields whose name looks like a secret (password, token, secret, authorization, cookie, hash) are
 * replaced by "[hidden]" at any depth.
 */

/** Severity of a log line, from the least to the most serious. */
export type Level = "debug" | "info" | "warn" | "error";
/** Numeric order of the levels, used to drop the lines below LOG_LEVEL. */
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
/** The environment, or a stand-in for it (tests pass their own). */
type Env = Record<string, string | undefined>;

/** The minimum level that is written, from LOG_LEVEL (default `info`; an unknown value also gives `info`). */
export function logLevel(env: Env = process.env): Level {
  const raw = env.LOG_LEVEL?.trim().toLowerCase();
  return raw === "debug" || raw === "info" || raw === "warn" || raw === "error" ? raw : "info";
}

/** The line format from LOG_FORMAT: `json` or `text`; when unset, `json` in production and `text` otherwise. */
export function logFormat(env: Env = process.env): "json" | "text" {
  const raw = env.LOG_FORMAT?.trim().toLowerCase();
  if (raw === "json" || raw === "text") return raw;
  return env.NODE_ENV === "production" ? "json" : "text";
}

/** Names of fields whose value is never logged. */
const SECRET_KEYS = /pass(word)?|hash|secret|token|authorization|cookie/i;

/**
 * Makes a value safe to log: fields whose name looks like a secret become "[hidden]", errors are reduced by serializeError, arrays
 * are cut to 50 items, strings to 500 characters and objects deeper than 4 levels become "[truncated]".
 */
export function scrubFields(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrubFields(v, depth + 1));
  if (value instanceof Error) return serializeError(value);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "[hidden]" : scrubFields(v, depth + 1)])
    );
  }
  if (typeof value === "string" && value.length > 500) return value.slice(0, 500) + "…";
  return value;
}

/** What is kept of an error: no `sql`, no parameters, no request objects that a driver may attach. */
export function serializeError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { message: String(err).slice(0, 500) };
  const e = err as Error & { code?: unknown; errno?: unknown; sqlState?: unknown; cause?: unknown };
  // Drizzle puts the bound values after "params:" in the message of a failed query: they are cut off (the cause has the real reason).
  const out: Record<string, unknown> = { name: e.name, message: e.message.split("\nparams:")[0].slice(0, 500) };
  if (e.code !== undefined) out.code = e.code;
  if (e.errno !== undefined) out.errno = e.errno;
  if (e.sqlState !== undefined) out.sqlState = e.sqlState;
  // The stack starts with the message, params included: it is taken from the first "at" line on.
  if (e.stack) out.stack = e.stack.split("\n").filter((l) => /^\s+at /.test(l)).slice(0, 8).join("\n");
  if (e.cause instanceof Error && e.cause !== err) out.cause = { name: e.cause.name, message: e.cause.message.slice(0, 500), code: (e.cause as { code?: unknown }).code };
  return out;
}

const instance = process.env.HOSTNAME || hostname();

/**
 * One log line. `json`: an object with the (scrubbed) fields followed by the fixed keys `time`, `level`, `msg` and `instance`, which a
 * field cannot overwrite. `text`: time, level and message, then the fields as JSON. `now` is a parameter for tests.
 */
export function formatLine(level: Level, msg: string, fields: Record<string, unknown>, format: "json" | "text", now = new Date()): string {
  const time = now.toISOString();
  if (format === "json") {
    // The fixed keys come last so a field can never overwrite them.
    return JSON.stringify({ ...(scrubFields(fields) as object), time, level, msg, instance });
  }
  const rest = Object.keys(fields).length ? " " + JSON.stringify(scrubFields(fields)) : "";
  return `${time} ${level.toUpperCase().padEnd(5)} ${msg}${rest}`;
}

/** Writes a line to stdout unless its level is below LOG_LEVEL. */
function write(level: Level, msg: string, fields: Record<string, unknown>) {
  if (ORDER[level] < ORDER[logLevel()]) return;
  process.stdout.write(formatLine(level, msg, fields, logFormat()) + "\n");
}

/** `logger.error("Login failed", err)` / `logger.info("Cleanup", { sessions: 3 })`. */
export const logger = {
  debug: (msg: string, fields: Record<string, unknown> = {}) => write("debug", msg, fields),
  info: (msg: string, fields: Record<string, unknown> = {}) => write("info", msg, fields),
  warn: (msg: string, fields: Record<string, unknown> = {}) => write("warn", msg, fields),
  /** The second argument is the error (or any value), put under `err`; more fields can follow. */
  error: (msg: string, err?: unknown, fields: Record<string, unknown> = {}) =>
    write("error", msg, err === undefined ? fields : { ...fields, err: serializeError(err) }),
};
