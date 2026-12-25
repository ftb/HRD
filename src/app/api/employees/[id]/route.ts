import { logger } from "@/lib/logger";
import { loadLanguageSettings } from "@/lib/language-settings";
import type { LanguageCode } from "@/lib/languages";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  employees,
  departments,
  developmentPlans,
  employeeCompetencies,
  competencies,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { isPrivilegedRole, requireSession } from "@/lib/auth-check";
import { isRole } from "@/lib/roles";
import {
  employeePublicSelect,
  canSeeSensitive,
  canSetPasswordOf,
  resolveManager,
} from "@/lib/employee-fields";
import { visibleCatalogItems } from "@/lib/catalog-validity";
import { hashPassword, isHashed, verifyPassword } from "@/lib/password";
import { passwordAllowedFor } from "@/lib/auth-mode";
import { recordAudit } from "@/lib/audit";
import { revokeAllSessions } from "@/lib/sessions";
import { clearThrottle } from "@/lib/login-throttle";
import { isEmailMode } from "@/lib/digest-rules";

/**
 * GET /api/employees/{id} — one person's profile with competency assessments and development plans.
 *
 * Access: a signed-in user who passes canSeeSensitive: the person themselves, their manager (by managerId),
 * administrators, HR and HR Development. Anyone else gets 403, so ids cannot be walked to list the staff.
 * Path: `id` — the employee id.
 * Effects: none. Competencies that are not in use (inactive, not started or expired) are returned only to the
 * privileged roles (visibleCatalogItems), with their validity status.
 * Returns: 200, the public employee fields plus `competencies` (assessment and competency data) and
 * `developmentPlans` (newest first).
 * Errors: 400 invalid id; 401 not signed in; 403 not allowed; 404 no such employee; 500 unexpected failure.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    if (Number.isNaN(employeeId)) {
      return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    }

    const [emp] = await db
      .select(employeePublicSelect)
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, employeeId));

    if (!emp) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    // A profile (contact details, competency assessments, plans) is for the employee, their
    // manager, administrators and HR only. Everyone else gets 403, so ids cannot be walked to
    // list the staff.
    if (!canSeeSensitive(session, emp)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Get competencies
    const userCompetencies = await db
      .select({
        id: employeeCompetencies.id,
        competencyId: competencies.id,
        name: competencies.name,
        category: competencies.category,
        description: competencies.description,
        active: competencies.active,
        validFrom: competencies.validFrom,
        validTo: competencies.validTo,
        currentScore: employeeCompetencies.currentScore,
        targetScore: employeeCompetencies.targetScore,
        notes: employeeCompetencies.notes,
        lastAssessedDate: employeeCompetencies.lastAssessedDate,
      })
      .from(employeeCompetencies)
      .innerJoin(competencies, eq(employeeCompetencies.competencyId, competencies.id))
      .where(eq(employeeCompetencies.employeeId, employeeId));

    // Get development plans
    const plans = await db
      .select()
      .from(developmentPlans)
      .where(eq(developmentPlans.employeeId, employeeId))
      .orderBy(desc(developmentPlans.createdAt));

    return NextResponse.json({
      ...emp,
      competencies: visibleCatalogItems(userCompetencies, session.role),
      developmentPlans: plans,
    });
  } catch (error: unknown) {
    logger.error("Error fetching employee", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/employees/{id} — edits a profile: personal data, preferences, password, status, manager and role.
 *
 * Access: the person themselves, administrators, HR and HR Development (others get 403). Reachable with a
 * temporary password, but then only to set a new password for oneself. `status` and `managerId` are applied only
 * for privileged callers (silently skipped otherwise); `role` is for administrators only.
 * Path: `id` — the employee id.
 * Body: any of name, bio, title, preferredLanguage (one of the enabled languages), notifyEmail (boolean), notifyTeams (boolean),
 * notifyEmailMode (immediate | daily | weekly), password (at least 8 characters and different from the current
 * one), avatarUrl, status, phone, location, linkedinUrl, githubUrl, portfolioUrl, managerId, role, and the
 * lists workExperience, education, certifications, spokenLanguages and skills (stored as JSON).
 * Effects: audit `employee.update` (changed fields) and `employee.role_change` (from/to). A new password is
 * stored hashed, lifts the sign-in lock, ends the person's other sessions (audit `session.revoked_all`), and is
 * temporary when someone else set it. A role equal to the current one is not a change.
 * Returns: 200, the updated employee without its password.
 * Errors: 400 invalid id, no fields, invalid manager/notify values/password/role (`role_invalid`, `role_self`)
 * or language not enabled (`language_not_enabled`); 403 not allowed, `role_admin_only`, not allowed to set this
 * password, or `PASSWORD_CHANGE_REQUIRED`; 404 no such employee; 409 `SSO_ONLY` for accounts that sign in through
 * single sign-on; 500 unexpected failure.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // Open to an account with a temporary password: choosing a new one is the one thing it may do.
    const auth = await requireSession(req, { allowPasswordChange: true });
    if ("response" in auth) return auth.response;
    const { session } = auth;

    const { id } = await context.params;
    const employeeId = parseInt(id, 10);
    if (Number.isNaN(employeeId)) {
      return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    }

    // Only the employee themselves, an administrator or an HR director may edit a profile.
    const privileged = isPrivilegedRole(session.role);
    if (!privileged && session.uid !== employeeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();

    if (session.mustChangePassword) {
      const onlyPassword = session.uid === employeeId && Object.keys(body).every((k) => k === "password");
      if (!onlyPassword || body.password === undefined) {
        return NextResponse.json(
          { error: "Password change required", code: "PASSWORD_CHANGE_REQUIRED" },
          { status: 403 }
        );
      }
    }

    const allowed = [
      "name",
      "bio",
      "title",
      "preferredLanguage",
      "notifyEmail",
      "notifyEmailMode",
      "notifyTeams",
      "password",
      "avatarUrl",
      "status",
      "phone",
      "location",
      "linkedinUrl",
      "githubUrl",
      "portfolioUrl",
      "workExperience",
      "education",
      "certifications",
      "skills",
      "spokenLanguages",
    ];

    // Employment status and the reporting line are managed by administrators and HR only.
    const privilegedOnly = ["status", "managerId"];
    allowed.push("managerId");

    // The role is the administrator's to give. Never one's own (so there is always an administrator left),
    // and only one of the known roles.
    if (body.role !== undefined) {
      if (session.role !== "administrator") {
        return NextResponse.json({ error: "Forbidden: only an administrator can change a role", code: "role_admin_only" }, { status: 403 });
      }
      if (!isRole(body.role)) {
        return NextResponse.json({ error: "Unknown role", code: "role_invalid" }, { status: 400 });
      }
      if (session.uid === employeeId) {
        return NextResponse.json({ error: "You cannot change your own role", code: "role_self" }, { status: 400 });
      }
    }

    const [target] = await db
      .select({ id: employees.id, role: employees.role, email: employees.email, password: employees.password })
      .from(employees)
      .where(eq(employees.id, employeeId));
    if (!target) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const updateData: Record<string, any> = {};
    if (body.role !== undefined && body.role !== target.role) updateData.role = body.role;
    for (const key of allowed) {
      if (body[key] === undefined) continue;
      if (!privileged && privilegedOnly.includes(key)) continue;

      if (key === "managerId") {
        const manager = await resolveManager(body.managerId, employeeId);
        if ("error" in manager) return NextResponse.json({ error: manager.error }, { status: 400 });
        updateData.managerId = manager.managerId;
        updateData.managerName = manager.managerName ?? "";
      } else if (key === "password") {
        if (!canSetPasswordOf(session, target)) {
          return NextResponse.json({ error: "Forbidden: only an administrator can change this password" }, { status: 403 });
        }
        if (!passwordAllowedFor(target.email)) {
          return NextResponse.json({ error: "Passwords are managed by single sign-on for this account.", code: "SSO_ONLY" }, { status: 409 });
        }
        if (typeof body.password !== "string" || body.password.length < 8) {
          return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
        }
        if (isHashed(target.password) && (await verifyPassword(body.password, target.password))) {
          return NextResponse.json({ error: "Choose a password different from the current one" }, { status: 400 });
        }
        updateData.password = await hashPassword(body.password);
        // Chosen by the person: no longer temporary. Set by HR or an administrator for someone else: temporary.
        updateData.mustChangePassword = session.uid !== employeeId;
      } else if (
        ["workExperience", "education", "certifications", "spokenLanguages", "skills"].includes(key) &&
        typeof body[key] === "object"
      ) {
        updateData[key] = JSON.stringify(body[key]);
      } else if (key === "notifyEmail") {
        if (typeof body.notifyEmail !== "boolean") {
          return NextResponse.json({ error: "notifyEmail must be true or false" }, { status: 400 });
        }
        updateData.notifyEmail = body.notifyEmail;
      } else if (key === "notifyTeams") {
        if (typeof body.notifyTeams !== "boolean") {
          return NextResponse.json({ error: "notifyTeams must be true or false" }, { status: 400 });
        }
        updateData.notifyTeams = body.notifyTeams;
      } else if (key === "notifyEmailMode") {
        if (!isEmailMode(body.notifyEmailMode)) {
          return NextResponse.json({ error: "notifyEmailMode must be immediate, daily or weekly" }, { status: 400 });
        }
        updateData.notifyEmailMode = body.notifyEmailMode;
      } else if (key === "preferredLanguage") {
        const { enabled } = await loadLanguageSettings();
        if (typeof body.preferredLanguage !== "string" || !enabled.includes(body.preferredLanguage as LanguageCode)) {
          return NextResponse.json(
            { error: "This language is not available.", code: "language_not_enabled", enabledLanguages: enabled },
            { status: 400 }
          );
        }
        updateData.preferredLanguage = body.preferredLanguage;
      } else {
        updateData[key] = body[key];
      }
    }

    if (Object.keys(updateData).length === 0) {
      // Same role as before and nothing else to change: nothing to do, not an error.
      if (body.role !== undefined && Object.keys(body).length === 1) {
        const [same] = await db.select().from(employees).where(eq(employees.id, employeeId));
        const { password: _p, ...safeSame } = same;
        return NextResponse.json(safeSame);
      }
      return NextResponse.json({ error: "No fields provided to update" }, { status: 400 });
    }

    await db
      .update(employees)
      .set(updateData)
      .where(eq(employees.id, employeeId));

    const [updated] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId));

    if (!updated) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const { password: _, ...safeEmployee } = updated;
    await recordAudit(session, "employee.update", "employee", employeeId, { fields: Object.keys(updateData) });
    if (updateData.role) {
      await recordAudit(session, "employee.role_change", "employee", employeeId, { from: target.role, to: updateData.role });
    }
    // A new password also lifts a sign-in lock on that account.
    if (updateData.password) {
      await clearThrottle(updated.email);
      // A new password ends the old sign-ins: all of them, except the one that just made the change.
      const ended = await revokeAllSessions(employeeId, session.uid === employeeId ? session.sessionId : undefined);
      if (ended > 0) await recordAudit(session, "session.revoked_all", "employee", employeeId, { reason: "password_change", count: ended });
    }

    return NextResponse.json(safeEmployee);
  } catch (error: unknown) {
    logger.error("Error updating employee profile", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
