import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { employees, departments, developmentPlans } from "@/db/schema";
import { and, count, eq, inArray, isNull, like, or, type SQL } from "drizzle-orm";
import { containsPattern, parsePage, parseSearch } from "@/lib/list-query";
import { randomBytes } from "node:crypto";
import { requirePrivileged } from "@/lib/auth-check";
import {
  employeePublicSelect,
  canSeeSensitive,
  stripSensitive,
  resolveManager,
} from "@/lib/employee-fields";
import { hashPassword } from "@/lib/password";
import { passwordAllowedFor } from "@/lib/auth-mode";
import { recordAudit } from "@/lib/audit";

/**
 * GET /api/employees — the staff directory, with how many plans each person has, ordered by name.
 *
 * Access: administrators, HR and HR Development (requirePrivileged); managers and employees get 403.
 * Query: `departmentId` (a department id, or "all"/absent for everybody), `search` (case and accent insensitive, in the
 * name, email, job title or department name), `activeOnly=1` (leaves out people switched off by the identity provider),
 * and `limit` (1 to 100) with `offset` for pages; without `limit` the whole directory is returned.
 * Effects: none. Contact details and the active plan are returned only where canSeeSensitive allows it (always, for the
 * privileged roles that can reach this route); otherwise they are blanked by stripSensitive. Plan counts and active plans
 * are looked up only for the people on the page.
 * Returns: 200, an array of employees (no password) with `plansCount` and `activePlan` (the first plan in
 * progress or under review). The header `X-Total-Count` is how many people match, whatever the page.
 * Errors: 400 invalid departmentId, limit or offset; 401 not signed in; 403 not privileged; 500 unexpected failure.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get("departmentId");
    const parsedDeptId = departmentId && departmentId !== "all" ? parseInt(departmentId, 10) : null;
    if (parsedDeptId !== null && Number.isNaN(parsedDeptId)) {
      return NextResponse.json({ error: "Invalid departmentId" }, { status: 400 });
    }
    const page = parsePage(searchParams);
    if ("problem" in page) return NextResponse.json({ error: page.problem }, { status: 400 });
    const search = parseSearch(searchParams);

    const conditions: SQL[] = [];
    if (parsedDeptId !== null) conditions.push(eq(employees.departmentId, parsedDeptId));
    if (searchParams.get("activeOnly") === "1") conditions.push(isNull(employees.deactivatedAt));
    if (search) {
      const pattern = containsPattern(search);
      conditions.push(or(like(employees.name, pattern), like(employees.email, pattern), like(employees.title, pattern), like(departments.name, pattern))!);
    }
    const where = and(...conditions);

    const [{ total }] = await db
      .select({ total: count() })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(where);

    const query = db
      .select(employeePublicSelect)
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(where)
      .orderBy(employees.name, employees.id);
    const empList = await (page.limit === null ? query : query.limit(page.limit).offset(page.offset));

    // Plan counts and the active plan, only for the people of this page
    const ids = empList.map((e) => e.id);
    const counts = ids.length
      ? await db
          .select({ employeeId: developmentPlans.employeeId, plansCount: count() })
          .from(developmentPlans)
          .where(inArray(developmentPlans.employeeId, ids))
          .groupBy(developmentPlans.employeeId)
      : [];
    const activePlans = ids.length
      ? await db
          .select()
          .from(developmentPlans)
          .where(and(inArray(developmentPlans.employeeId, ids), inArray(developmentPlans.status, ["in_progress", "under_review"])))
          .orderBy(developmentPlans.id)
      : [];
    const countOf = new Map(counts.map((c) => [c.employeeId, c.plansCount]));
    const activeOf = new Map<number, (typeof activePlans)[number]>();
    for (const p of activePlans) if (!activeOf.has(p.employeeId)) activeOf.set(p.employeeId, p);

    // Everyone signed in sees the directory; contact details and plans only where allowed.
    const result = empList.map((emp) => {
      const visible = canSeeSensitive(session, emp);
      const base = visible ? emp : stripSensitive(emp);
      return {
        ...base,
        plansCount: countOf.get(emp.id) ?? 0,
        activePlan: visible ? activeOf.get(emp.id) : undefined,
      };
    });

    return NextResponse.json(result, { headers: { "X-Total-Count": String(total) } });
  } catch (error: unknown) {
    logger.error("Error fetching employees", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/employees — onboards a new team member.
 *
 * Access: administrators, HR and HR Development (requirePrivileged); anyone else gets 403.
 * Body: `name`, `email`, `title` (required); `departmentId`, `level` (default "Mid-Level"), `managerId`
 * (an existing employee id, or empty), `managerName` (free-text label, used only without a managerId),
 * `bio`, `password` (at least 8 characters, optional).
 * Effects: the email is stored in lower case and the account is created active with a placeholder avatar.
 * With password sign-in allowed, a password is set (the one supplied, or a random temporary one) and the person
 * must change it at the first sign-in; with single sign-on only, the account gets a random password nobody
 * knows. Writes the audit entry `employee.create`.
 * Returns: 201, the new employee without its password, plus `temporaryPassword` (shown once) when one was generated.
 * Errors: 400 missing name/email/title, short password, or invalid manager; 403 not privileged;
 * 409 `SSO_ONLY` when a password is sent for an email that signs in through single sign-on; 500 unexpected failure.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email: rawEmail, departmentId, title, level = "Mid-Level", managerId, managerName = "", bio = "", password } = body;

    const auth = await requirePrivileged(req);
    if ("response" in auth) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR can onboard team members." },
        { status: 403 }
      );
    }

    if (!name || !rawEmail || !title) {
      return NextResponse.json(
        { error: "Name, email, and title are required" },
        { status: 400 }
      );
    }

    if (password !== undefined && (typeof password !== "string" || password.length < 8)) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    // The manager is chosen by id. A plain name is accepted only as a label for a manager outside the
    // system (for example the board) and gives that person no access.
    const manager = await resolveManager(managerId);
    if ("error" in manager) return NextResponse.json({ error: manager.error }, { status: 400 });

    // Login looks emails up in lower case, so store them that way.
    const email = String(rawEmail).trim().toLowerCase();
    // With single sign-on only, the person signs in at the identity provider: the account gets a password nobody
    // knows and nothing is handed out. Otherwise: the one supplied, or a temporary one shown once.
    const ssoOnly = !passwordAllowedFor(email);
    if (ssoOnly && password !== undefined) {
      return NextResponse.json({ error: "Passwords are managed by single sign-on.", code: "SSO_ONLY" }, { status: 409 });
    }
    const temporaryPassword = ssoOnly || password ? undefined : randomBytes(12).toString("base64url");
    const passwordHash = await hashPassword(ssoOnly ? randomBytes(32).toString("base64url") : (password ?? temporaryPassword!));

    const created = await insertReturning(employees, {
        name,
        email,
        password: passwordHash,
        // Set by HR, so temporary: the new employee chooses their own at the first sign-in.
        mustChangePassword: !ssoOnly,
        departmentId: departmentId ? parseInt(departmentId, 10) : null,
        title,
        level,
        managerId: manager.managerId,
        managerName: manager.managerName ?? (typeof managerName === "string" ? managerName : ""),
        bio,
        avatarUrl: `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=256&h=256&q=80`,
        status: "active",
      });

    const { password: _password, ...newEmp } = created;
    await recordAudit(auth.session, "employee.create", "employee", created.id, { email, managerId: manager.managerId });

    return NextResponse.json(temporaryPassword ? { ...newEmp, temporaryPassword } : newEmp, { status: 201 });
  } catch (error: unknown) {
    logger.error("Error creating employee", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
