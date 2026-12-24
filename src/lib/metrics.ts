import { monitorEventLoopDelay } from "node:perf_hooks";
import { gt, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { loginThrottle, sessions } from "@/db/schema";

/**
 * Metrics in the Prometheus text format, for GET /api/metrics (see that route for the token).
 *
 * These describe this instance (process, event loop, its database pool) and the state of the data every instance
 * shares (people, sessions, locks). Requests per second, latency and status codes are not here: they are the
 * reverse proxy's job (nginx, the cloud load balancer), which sees every request.
 */

/** One metric: its name, help text, type and values (one, or one per set of labels). */
export interface Sample {
  name: string;
  help: string;
  type: "gauge" | "counter";
  /** One value, or one per label set. */
  values: { labels?: Record<string, string>; value: number }[];
}

// A label value as the Prometheus text format wants it: backslash, double quote and newline escaped.
const escapeLabel = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");

/** The samples in the Prometheus text format (`# HELP`, `# TYPE`, one line per value); a value that is not finite is written as 0. */
export function formatMetrics(samples: Sample[]): string {
  const out: string[] = [];
  for (const s of samples) {
    out.push(`# HELP ${s.name} ${s.help}`, `# TYPE ${s.name} ${s.type}`);
    for (const v of s.values) {
      const labels = v.labels && Object.keys(v.labels).length ? `{${Object.entries(v.labels).map(([k, val]) => `${k}="${escapeLabel(val)}"`).join(",")}}` : "";
      out.push(`${s.name}${labels} ${Number.isFinite(v.value) ? v.value : 0}`);
    }
  }
  return out.join("\n") + "\n";
}

// A sample with a single unlabelled value (a gauge unless said otherwise).
const one = (name: string, help: string, value: number, type: Sample["type"] = "gauge"): Sample => ({ name, help, type, values: [{ value }] });

// The event loop delay recorder of this process, created on the first scrape.
let loopDelay: ReturnType<typeof monitorEventLoopDelay> | null = null;

/** The pool of connections of this instance, read from the driver; null when the driver changes its internals. */
function poolState(): { total: number; free: number; queued: number } | null {
  try {
    const core = (pool as unknown as { pool: { _allConnections: { length: number }; _freeConnections: { length: number }; _connectionQueue: { length: number } } }).pool;
    return { total: core._allConnections.length, free: core._freeConnections.length, queued: core._connectionQueue.length };
  } catch {
    return null;
  }
}

// Shared data is counted at most every 15 seconds per instance, however often it is scraped.
// The shared (database) figures are counted at most every 15 seconds per instance, however often it is scraped.
const SHARED_TTL_MS = 15_000;
let sharedCache: { at: number; samples: Sample[] } | null = null;

// The figures every instance shares: active sessions, locked sign-in counters, accounts by state, audit log size. Cached for SHARED_TTL_MS.
async function sharedSamples(now: number): Promise<Sample[]> {
  if (sharedCache && now - sharedCache.at < SHARED_TTL_MS) return sharedCache.samples;
  const [{ active }] = await db.select({ active: sql<number>`count(*)` }).from(sessions).where(gt(sessions.expiresAt, now));
  const [{ locked }] = await db.select({ locked: sql<number>`count(*)` }).from(loginThrottle).where(gt(loginThrottle.lockedUntil, now));
  const [{ total, off }] = await db
    .select({ total: sql<number>`count(*)`, off: sql<number>`coalesce(sum(deactivated_at is not null), 0)` })
    .from(sql`employees`);
  // An estimate from the table statistics: counting millions of audit rows on every scrape would cost more than it tells.
  const [audit] = await db.execute(sql`select table_rows as n from information_schema.tables where table_schema = database() and table_name = 'audit_log'`);
  const auditRows = Number((audit as unknown as { n?: number }[])[0]?.n ?? 0);

  const samples: Sample[] = [
    one("hrd_sessions_active", "Sessions that have not expired", Number(active)),
    one("hrd_login_locks_active", "Sign-in counters that are locked now (accounts and addresses)", Number(locked)),
    {
      name: "hrd_employees",
      help: "Accounts by state",
      type: "gauge",
      values: [
        { labels: { state: "active" }, value: Number(total) - Number(off) },
        { labels: { state: "deactivated" }, value: Number(off) },
      ],
    },
    one("hrd_audit_log_rows_estimate", "Rows of the audit log table (estimate)", auditRows),
  ];
  sharedCache = { at: now, samples };
  return samples;
}

/**
 * The metrics text of this instance: process figures, the database pool and a ping, plus the shared data figures.
 * If the database does not answer, only `hrd_db_up 0` is added to the process figures. `now` is for the tests.
 */
export async function collectMetrics(now = Date.now()): Promise<string> {
  loopDelay ??= monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  const mem = process.memoryUsage();

  const samples: Sample[] = [
    one("hrd_up", "This instance is running", 1),
    one("hrd_process_uptime_seconds", "Seconds since this instance started", Math.round(process.uptime())),
    one("hrd_process_resident_memory_bytes", "Resident memory of this instance", mem.rss),
    one("hrd_nodejs_heap_used_bytes", "Heap in use", mem.heapUsed),
    one("hrd_nodejs_eventloop_lag_p99_seconds", "99th percentile of the event loop delay since start", (loopDelay.percentile(99) || 0) / 1e9),
  ];

  const state = poolState();
  if (state) {
    samples.push({
      name: "hrd_db_pool_connections",
      help: "Connections of this instance's database pool",
      type: "gauge",
      values: [
        { labels: { state: "total" }, value: state.total },
        { labels: { state: "free" }, value: state.free },
        { labels: { state: "queued" }, value: state.queued },
      ],
    });
  }

  const started = process.hrtime.bigint();
  try {
    await db.execute(sql`select 1`);
    samples.push(one("hrd_db_up", "The database answers", 1), one("hrd_db_ping_seconds", "Time of a trivial query", Number(process.hrtime.bigint() - started) / 1e9));
    samples.push(...(await sharedSamples(now)));
  } catch {
    samples.push(one("hrd_db_up", "The database answers", 0));
  }
  return formatMetrics(samples);
}
