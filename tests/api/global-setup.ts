import { BASE, PASSWORD, USERS, Client } from "./helpers";
import { SSO_ENABLED, startIdp, stopIdp } from "./mock-idp";

/** Fails early with a readable message, then loads the demo data once so every run starts from the same state. */
export default async function setup() {
  // The stand-in identity provider lives for the whole run (TEST_SSO=1).
  if (SSO_ENABLED) await startIdp();
  try {
    await prepare();
  } catch (err) {
    if (SSO_ENABLED) await stopIdp();
    throw err;
  }
  return async () => {
    if (SSO_ENABLED) await stopIdp();
  };
}

async function prepare() {
  let health: Response;
  try {
    health = await fetch(`${BASE}/api/health`);
  } catch {
    throw new Error(
      `Cannot reach the app at ${BASE}. Start it first (npm run dev, with DATABASE_URL pointing at a test database) ` +
        `or set TEST_BASE_URL. See tests/README.md.`
    );
  }
  if (!health.ok) {
    throw new Error(`${BASE}/api/health answered ${health.status}: the database is not reachable or not migrated.`);
  }

  // Emails of earlier runs would be counted by the recovery tests.
  if (process.env.TEST_MAIL_OUTBOX) {
    const { rm, mkdir } = await import("node:fs/promises");
    await rm(process.env.TEST_MAIL_OUTBOX, { recursive: true, force: true });
    await mkdir(process.env.TEST_MAIL_OUTBOX, { recursive: true });
  }

  const anon = new Client();
  const first = await anon.post("/api/seed");
  if (first.status === 200) return;

  const admin = new Client();
  const login = await admin.login(USERS.admin, PASSWORD);
  if (login.status !== 200) {
    throw new Error(
      `The database already has data and ${USERS.admin} cannot sign in with TEST_PASSWORD. ` +
        `Use an empty test database, or set TEST_PASSWORD to the server's SEED_DEMO_PASSWORD.`
    );
  }
  const res = await admin.post("/api/seed");
  if (res.status !== 200) throw new Error(`Seeding failed (${res.status}): ${JSON.stringify(res.body)}`);
}
