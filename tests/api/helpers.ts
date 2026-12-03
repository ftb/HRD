export const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
/** Password of the seeded demo accounts: SEED_DEMO_PASSWORD of the server, or "password123" in development. */
export const PASSWORD = process.env.TEST_PASSWORD ?? "password123";

/** Demo accounts created by the seed (src/lib/seed-data.ts). */
export const USERS = {
  admin: "admin@company.internal", // administrator
  hr: "elena.rostova@company.internal", // hr_director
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
}

/** Minimal HTTP client with its own cookie jar, so each instance is one signed-in (or anonymous) user. */
export class Client {
  private cookies = new Map<string, string>();

  constructor(private base = BASE) {}

  setCookie(name: string, value: string) {
    this.cookies.set(name, value);
  }

  async request<T = any>(method: string, path: string, body?: unknown): Promise<Res<T>> {
    const headers: Record<string, string> = {};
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
    return { status: res.status, body: parsed };
  }

  get = <T = any>(path: string) => this.request<T>("GET", path);
  post = <T = any>(path: string, body?: unknown) => this.request<T>("POST", path, body ?? {});
  patch = <T = any>(path: string, body: unknown) => this.request<T>("PATCH", path, body);
  delete = <T = any>(path: string) => this.request<T>("DELETE", path);

  async login(email: string, password = PASSWORD): Promise<Res> {
    return this.post("/api/auth/login", { email, password });
  }
}

export async function loginAs(email: string): Promise<Client> {
  const client = new Client();
  const res = await client.login(email);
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
