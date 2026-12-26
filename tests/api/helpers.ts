export const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
/** Password of the seeded demo accounts: SEED_DEMO_PASSWORD of the server, or "password123" in development. */
export const PASSWORD = process.env.TEST_PASSWORD ?? "password123";

/** Demo accounts created by the seed (src/lib/seed-data.ts). */
export const USERS = {
  admin: "admin@company.internal", // administrator
  hr: "elena.rostova@company.internal", // hr
  sarah: "sarah.jenkins@company.internal", // manager, manages Alex
  marcus: "marcus.vance@company.internal", // manager, manages Priya
  alex: "alex.rivera@company.internal", // employee, reports to Sarah
  priya: "priya.patel@company.internal", // employee, reports to Marcus
  david: "david.kim@company.internal", // employee with no manager link
  jordan: "jordan.hayes@company.internal", // employee, reports to Alex (not a manager role)
} as const;

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Minimal HTTP client with its own cookie jar, so each instance is one signed-in (or anonymous) user. */
export class Client {
  private cookies = new Map<string, string>();
  // Every client acts as its own IP address. The app reads it from X-Forwarded-For (Next.js fills that
  // with the socket address when it is missing), so without this every test would share the IP limits.
  private extraHeaders: Record<string, string> = {
    "x-forwarded-for": `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`,
  };

  constructor(private base = BASE) {}

  /** The current value of a cookie held by this client (for example to replay it from another client). */
  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  /** All the cookies of this client as a Cookie header, to make a request that needs the raw response (a file). */
  cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  /** A header sent with every request, for example X-Forwarded-For to act as a given IP address. */
  setHeader(name: string, value: string) {
    this.extraHeaders[name] = value;
  }

  setCookie(name: string, value: string) {
    this.cookies.set(name, value);
  }

  async request<T = any>(method: string, path: string, body?: unknown): Promise<Res<T>> {
    const headers: Record<string, string> = { ...this.extraHeaders };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const res = await fetch(this.base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const idx = pair.indexOf("=");
      const name = pair.slice(0, idx);
      const value = pair.slice(idx + 1);
      if (value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }

  /** POST a multipart form (a file upload). The response is parsed as JSON like request() does. */
  async upload<T = any>(path: string, form: FormData): Promise<Res<T>> {
    const headers: Record<string, string> = { ...this.extraHeaders };
    if (this.cookies.size > 0) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(this.base + path, { method: "POST", headers, body: form, redirect: "manual" });
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }

  /** GET a binary file (for example an .xlsx): status, headers and the bytes. */
  async download(path: string): Promise<{ status: number; headers: Headers; bytes: Uint8Array }> {
    const headers: Record<string, string> = { ...this.extraHeaders };
    if (this.cookies.size > 0) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(this.base + path, { headers, redirect: "manual" });
    return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
  }

  get = <T = any>(path: string) => this.request<T>("GET", path);
  post = <T = any>(path: string, body?: unknown) => this.request<T>("POST", path, body ?? {});
  patch = <T = any>(path: string, body: unknown) => this.request<T>("PATCH", path, body);
  put = <T = any>(path: string, body: unknown) => this.request<T>("PUT", path, body);
  delete = <T = any>(path: string) => this.request<T>("DELETE", path);

  async login(email: string, password = PASSWORD): Promise<Res> {
    return this.post("/api/auth/login", { email, password });
  }
}

export async function loginAs(email: string): Promise<Client> {
  return loginWith(email, PASSWORD);
}

/** Like loginAs with a given password. (A separate function: loginAs is passed to .map(), which would hand it the index.) */
export async function loginWith(email: string, password: string): Promise<Client> {
  const client = new Client();
  const res = await client.login(email, password);
  if (res.status !== 200) throw new Error(`Login as ${email} failed (${res.status}): ${JSON.stringify(res.body)}`);
  return client;
}

/** Wipes and reloads the demo data. Needs the demo administrator account. */
export async function reseed(): Promise<void> {
  const fresh = new Client();
  const first = await fresh.post("/api/seed");
  if (first.status === 200) return;
  const admin = await loginAs(USERS.admin);
  const res = await admin.post("/api/seed");
  if (res.status !== 200) throw new Error(`Seeding failed (${res.status}): ${JSON.stringify(res.body)}`);
}

export async function employeeIdByEmail(client: Client, email: string): Promise<number> {
  const { body } = await client.get<any[]>("/api/employees");
  const found = body.find((e) => e.email === email);
  if (!found) throw new Error(`No employee ${email}`);
  return found.id;
}

/** The development plan of an employee, found through the plans list (needs a user who can see it). */
export async function planIdOfEmployee(client: Client, employeeId: number): Promise<number> {
  const { body } = await client.get<any[]>("/api/plans");
  const found = body.find((p) => p.employeeId === employeeId);
  if (!found) throw new Error(`No plan for employee ${employeeId}`);
  return found.id;
}

// ---- Emails: the app under test writes them as JSON files when started with MAIL_OUTBOX_DIR ----

/** Directory of sent emails: TEST_MAIL_OUTBOX, which must equal MAIL_OUTBOX_DIR of the app (same machine). */
export const OUTBOX = process.env.TEST_MAIL_OUTBOX;

export interface SentMail {
  to: string;
  subject: string;
  text: string;
  file: string;
}

export async function mailsTo(email: string): Promise<SentMail[]> {
  const { readdir, readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  let files: string[] = [];
  try {
    files = (await readdir(OUTBOX!)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const mails: SentMail[] = [];
  for (const f of files) {
    const mail = JSON.parse(await readFile(path.join(OUTBOX!, f), "utf8"));
    if (mail.to === email) mails.push({ ...mail, file: f });
  }
  return mails;
}

/** Waits for the app to write the email (it sends in the background after answering). */
export async function waitForMails(email: string, count: number, timeoutMs = 5000): Promise<SentMail[]> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const mails = await mailsTo(email);
    if (mails.length >= count || Date.now() > until) return mails;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** The reset token in the link of a recovery email. */
export function tokenFromMail(mail: SentMail): string {
  const m = mail.text.match(/reset-password\?token=([A-Za-z0-9_%.-]+)/);
  if (!m) throw new Error("No reset link in the email:\n" + mail.text);
  return decodeURIComponent(m[1]);
}

/** Switches the optional modules (1:1 meetings, recognitions) on or off; a reseed leaves them off. */
export async function setModules(admin: Client, on: { oneToOne?: boolean; recognitions?: boolean }): Promise<void> {
  const updates: { key: string; value: string }[] = [];
  if (on.oneToOne !== undefined) updates.push({ key: "feature_one_to_one", value: String(on.oneToOne) });
  if (on.recognitions !== undefined) updates.push({ key: "feature_recognitions", value: String(on.recognitions) });
  const res = await admin.patch("/api/admin/settings", { updates });
  if (res.status >= 300) throw new Error(`Could not set the modules: ${res.status}`);
}

/**
 * A person has one plan in progress at a time, and the demo data gives each of them one. A test that starts a second
 * plan for the same person first puts theirs under review (which does not count); the function returned puts it back.
 */
export async function stepAside(admin: Client, employeeId: number): Promise<() => Promise<void>> {
  const { body } = await admin.get<any[]>("/api/plans");
  const running = body.filter((p) => p.employeeId === employeeId && p.status === "in_progress");
  for (const p of running) {
    const res = await admin.patch(`/api/plans/${p.id}`, { status: "under_review" });
    if (res.status >= 300) throw new Error(`stepAside: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return async () => {
    for (const p of running) await admin.patch(`/api/plans/${p.id}`, { status: "in_progress" });
  };
}
