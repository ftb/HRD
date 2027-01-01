import {
  mysqlTable,
  int,
  text,
  varchar,
  timestamp,
  boolean,
  bigint,
  double,
  uniqueIndex,
  index,
  customType,
} from "drizzle-orm/mysql-core";
import { relations } from "drizzle-orm";

/**
 * Departments. Each has a budget for the development plans of its people and an icon (the name of an icon, "Briefcase" by default) for the UI.
 * Deleting a department keeps its employees, who are left without a department (`employees.department_id` is set to null).
 */
export const departments = mysqlTable("departments", {
  id: int("id").primaryKey().autoincrement(),
  name: text("name").notNull(),
  code: varchar("code", { length: 255 }).notNull().unique(),
  budget: int("budget").default(25000).notNull(),
  description: text("description"),
  icon: varchar("icon", { length: 255 }).default("Briefcase").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * People: one row per account and per person in the directory.
 * - `role` is one of the app roles (see src/lib/roles.ts); `password` is a scrypt hash.
 * - `managerId` points at another row of this table (not enforced by a foreign key); `managerName` is a stored copy of the label.
 * - A person switched off by the identity provider is not deleted: `deactivatedAt` is set (see src/lib/scim.ts).
 * - The profile / CV fields marked "JSON array string" hold JSON text, parsed by src/lib/employee-fields.ts.
 */
export const employees = mysqlTable("employees", {
  id: int("id").primaryKey().autoincrement(),
  name: text("name").notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password: varchar("password", { length: 255 }).notNull(), // scrypt hash, never plaintext
  /** True after a temporary password was set: the person has to choose their own at the next sign-in. */
  mustChangePassword: boolean("must_change_password").default(false).notNull(), // true after a temporary password
  /**
   * Set (epoch ms) when the identity provider (SCIM) switches the person off: no sign-in, no sessions, the data is kept.
   * Null while the person is active.
   */
  deactivatedAt: bigint("deactivated_at", { mode: "number" }), // epoch ms
  /**
   * The identifier the identity provider uses for this person (SCIM `externalId`); with Entra ID it is the object id.
   */
  scimExternalId: varchar("scim_external_id", { length: 255 }).unique(),
  /** One of ROLES in src/lib/roles.ts: administrator, hr_development, hr, manager, employee. */
  role: varchar("role", { length: 255 }).default("employee").notNull(), // administrator, hr, manager, employee
  preferredLanguage: varchar("preferred_language", { length: 255 }).default("it").notNull(), // it, en, es, fr, de
  notifyEmail: boolean("notify_email").default(true).notNull(), // also send the notifications by email (they are always in the app)
  /** How the email copy of a notification arrives: `immediate`, `daily` or `weekly` (see src/lib/digest-rules.ts). */
  notifyEmailMode: varchar("notify_email_mode", { length: 12 }).default("immediate").notNull(), // how the email copy arrives: immediate | daily | weekly (see src/lib/digest-rules.ts)
  /** Also send the notifications as Microsoft Teams activity alerts, when that integration is set up (see src/lib/teams-graph.ts). */
  notifyTeams: boolean("notify_teams").default(true).notNull(),
  departmentId: int("department_id").references(() => departments.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  level: varchar("level", { length: 255 }).default("Mid-Level").notNull(), // Junior, Mid-Level, Senior, Lead, Manager, Director
  /** The person's manager (another row of this table). */
  managerId: int("manager_id"),
  managerName: text("manager_name"),
  avatarUrl: text("avatar_url"),
  hireDate: text("hire_date"),
  bio: text("bio"),
  phone: text("phone"),
  location: text("location"),
  linkedinUrl: text("linkedin_url"),
  githubUrl: text("github_url"),
  portfolioUrl: text("portfolio_url"),
  workExperience: text("work_experience"), // JSON array string
  education: text("education"), // JSON array string
  certifications: text("certifications"), // JSON array string
  skills: text("skills"), // JSON array string
  spokenLanguages: text("spoken_languages"), // JSON array string
  /** `active` or `on_leave`. Not the same as deactivation, which is `deactivatedAt`. */
  status: varchar("status", { length: 255 }).default("active").notNull(), // active, on_leave
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Settings and feature switches as text key/value pairs (optional modules, talent features, notification thresholds,
 * AI provider, the time of the last SCIM contact...). Only an administrator changes them.
 */
export const systemSettings = mysqlTable("system_settings", {
  id: int("id").primaryKey().autoincrement(),
  key: varchar("key", { length: 255 }).notNull().unique(),
  value: text("value").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * The competency catalog (competency matrix). `benchmarks` describes what each level 1-5 looks like.
 * Validity (`active`, `validFrom`, `validTo`) decides whether the item can be chosen; see src/lib/catalog-validity.ts.
 */
export const competencies = mysqlTable("competencies", {
  id: int("id").primaryKey().autoincrement(),
  name: text("name").notNull(),
  category: text("category").notNull(), // Technical, Leadership, Communication, Strategic, Execution
  description: text("description").notNull(),
  benchmarks: text("benchmarks"), // guidelines for levels 1-5
  /**
   * In use only while `active` and today is inside [`validFrom`, `validTo`] (calendar days YYYY-MM-DD, both optional).
   * The same three columns exist on the other catalogs.
   */
  active: boolean("active").default(true).notNull(),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * The assessment of one person on one competency: current and target score (1 to 5), with notes and the date of the last assessment.
 */
export const employeeCompetencies = mysqlTable("employee_competencies", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  competencyId: int("competency_id").references(() => competencies.id, { onDelete: "cascade" }).notNull(),
  currentScore: int("current_score").default(1).notNull(), // 1 to 5
  targetScore: int("target_score").default(4).notNull(), // 1 to 5
  notes: text("notes"),
  lastAssessedDate: text("last_assessed_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Development plans (70-20-10), many per person; at most one can be `in_progress` at a time (see src/lib/plan-single.ts).
 * The status life cycle is in src/lib/plan-status.ts. `budgetSpent` and `completionPercentage` are totals worked out from the
 * goals and kept up to date by the goals routes. The plan starts when both signatures are in.
 */
export const developmentPlans = mysqlTable("development_plans", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  period: text("period").notNull(), // e.g. "Annual 2026", "H1 2026"
  targetRole: text("target_role").notNull(),
  /**
   * `draft` (a new plan, until both signatures are in), `in_progress`, `under_review`, `completed`, or the legacy `needs_attention`.
   */
  status: varchar("status", { length: 255 }).default("in_progress").notNull(), // draft (new plan, until both signatures), in_progress, under_review, completed, needs_attention
  priority: varchar("priority", { length: 255 }).default("medium").notNull(), // high, medium, low
  careerVision: text("career_vision"),
  strengths: text("strengths"),
  areasForGrowth: text("areas_for_growth"),
  budgetAllocated: int("budget_allocated").default(2000).notNull(),
  budgetSpent: int("budget_spent").default(0).notNull(),
  mentorName: text("mentor_name"),
  mentorTitle: text("mentor_title"),
  completionPercentage: int("completion_percentage").default(0).notNull(),
  startDate: text("start_date"),
  targetCompletionDate: text("target_completion_date"),
  managerSignoff: boolean("manager_signoff").default(false).notNull(),
  employeeSignoff: boolean("employee_signoff").default(false).notNull(),
  /**
   * When each signature was given (epoch ms). A signature is final: once set it is never withdrawn or re-dated.
   * Null for a signature that is pending, or that was given before the date was recorded.
   */
  managerSignedAt: bigint("manager_signed_at", { mode: "number" }), // epoch ms
  employeeSignedAt: bigint("employee_signed_at", { mode: "number" }), // epoch ms
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  // the plans list is ordered by last update and filtered by status
  index("development_plans_updated_idx").on(t.updatedAt, t.id),
  index("development_plans_status_idx").on(t.status),
]);

/**
 * The objectives of a plan (OKR): each has measurable key results. Goals can point at a key result
 * (`plan_goals.key_result_id`) so that what they achieve moves it forward. Progress rules are in src/lib/okr.ts.
 */
export const planObjectives = mysqlTable("plan_objectives", {
  id: int("id").primaryKey().autoincrement(),
  planId: int("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * A measurable result of an objective: it goes from `startValue` to `targetValue`, and `currentValue` says where it is now.
 */
export const planKeyResults = mysqlTable("plan_key_results", {
  id: int("id").primaryKey().autoincrement(),
  objectiveId: int("objective_id").references(() => planObjectives.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  /** Free label such as "%", "clients", "hours"; may be empty. */
  unit: varchar("unit", { length: 32 }).default("").notNull(), // "%", "clienti", "ore"... (free label, may be empty)
  startValue: double("start_value").default(0).notNull(),
  targetValue: double("target_value").notNull(),
  currentValue: double("current_value").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * The goals (initiatives) of a plan. `frameworkCategory` is `experiential_70`, `social_20`, `formal_10` or `self_learning`;
 * the `resource*` columns are used only by self-learning initiatives (see src/lib/self-learning.ts).
 */
export const planGoals = mysqlTable("plan_goals", {
  id: int("id").primaryKey().autoincrement(),
  planId: int("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  frameworkCategory: text("framework_category").notNull(), // "experiential_70" | "social_20" | "formal_10" | "self_learning"
  description: text("description"),
  targetDate: text("target_date"),
  status: varchar("status", { length: 255 }).default("not_started").notNull(), // "not_started" | "in_progress" | "completed"
  priority: varchar("priority", { length: 255 }).default("medium").notNull(), // "low" | "medium" | "high"
  successCriteria: text("success_criteria"),
  evidenceNotes: text("evidence_notes"),
  estimatedHours: int("estimated_hours").default(10),
  cost: int("cost").default(0),
  /** `book`, `film`, `video` or `podcast`; set only for self-learning initiatives, null otherwise. */
  resourceType: varchar("resource_type", { length: 32 }), // "book" | "film" | "video" | "podcast"
  resourceCreator: text("resource_creator"), // author, director, channel or host
  resourceUrl: text("resource_url"), // link (video, podcast, page of the book...)
  /**
   * The key result this goal contributes to; null when it is not tied to one. Deleting the key result keeps the goal.
   */
  keyResultId: int("key_result_id").references(() => planKeyResults.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Check-ins on a plan: who reviewed it, when, how it is going and what was said. */
export const planReviews = mysqlTable("plan_reviews", {
  id: int("id").primaryKey().autoincrement(),
  planId: int("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }).notNull(),
  reviewerName: text("reviewer_name").notNull(),
  reviewerRole: text("reviewer_role").notNull(), // "Manager", "HR Business Partner", "Mentor"
  reviewDate: text("review_date").notNull(),
  /** "Exceeding Expectations", "On Track", "Needs Attention" or "Blocked". */
  overallRating: varchar("overall_rating", { length: 255 }).default("On Track").notNull(), // "Exceeding Expectations", "On Track", "Needs Attention", "Blocked"
  keyAchievements: text("key_achievements"),
  feedback: text("feedback").notNull(),
  employeeReflections: text("employee_reflections"),
  nextMilestones: text("next_milestones"),
  status: varchar("status", { length: 255 }).default("completed").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * The training course catalog. Validity (`active`, `validFrom`, `validTo`) decides whether a course can be added to a plan;
 * see src/lib/catalog-validity.ts.
 */
export const trainingCourses = mysqlTable("training_courses", {
  id: int("id").primaryKey().autoincrement(),
  title: text("title").notNull(),
  provider: text("provider").notNull(),
  category: text("category").notNull(), // Leadership, Tech & Engineering, Data & AI, Soft Skills, Agile & Project Mgmt
  frameworkCategory: varchar("framework_category", { length: 255 }).default("formal_10").notNull(),
  durationHours: int("duration_hours").default(12).notNull(),
  cost: int("cost").default(450).notNull(),
  level: varchar("level", { length: 255 }).default("Intermediate").notNull(), // Beginner, Intermediate, Advanced
  description: text("description").notNull(),
  skillsCovered: text("skills_covered"),
  certificationOffered: boolean("certification_offered").default(true).notNull(),
  url: text("url"),
  // In use only while active and today is inside [validFrom, validTo] (calendar days YYYY-MM-DD, both optional).
  active: boolean("active").default(true).notNull(),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Career blueprints: ready-made plans (role, vision, budget and the goals as JSON) from which a new plan can be created.
 * Validity works as for the other catalogs.
 */
export const careerBlueprints = mysqlTable("career_blueprints", {
  id: int("id").primaryKey().autoincrement(),
  name: text("name").notNull(),
  targetRole: text("target_role").notNull(),
  departmentName: text("department_name").notNull(),
  period: varchar("period", { length: 255 }).default("Annual 2026").notNull(),
  careerVision: text("career_vision"),
  strengths: text("strengths"),
  areasForGrowth: text("areas_for_growth"),
  budgetAllocated: int("budget_allocated").default(2500).notNull(),
  goalsJson: text("goals_json").notNull(), // JSON array string
  // In use only while active and today is inside [validFrom, validTo] (calendar days YYYY-MM-DD, both optional).
  active: boolean("active").default(true).notNull(),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Target roles with their benchmarks (core competencies, target score, yearly budget, years of experience).
 * Validity works as for the other catalogs.
 */
export const targetRoles = mysqlTable("target_roles", {
  id: int("id").primaryKey().autoincrement(),
  title: text("title").notNull(),
  department: text("department").notNull(),
  level: varchar("level", { length: 255 }).default("Senior").notNull(), // Junior, Mid-Level, Senior, Lead, Manager, Director
  coreCompetencies: text("core_competencies"),
  benchmarkTargetScore: int("benchmark_target_score").default(4).notNull(), // 1 to 5
  targetAnnualBudget: int("target_annual_budget").default(2500).notNull(),
  experienceYears: varchar("experience_years", { length: 255 }).default("3-5 years"),
  description: text("description"),
  // In use only while active and today is inside [validFrom, validTo] (calendar days YYYY-MM-DD, both optional).
  active: boolean("active").default(true).notNull(),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Failed sign-in attempts. A key is the SHA-256 of a scope and a value (an account's email, or an address), so nothing readable
 * is stored; see src/lib/login-throttle.ts.
 */
export const loginThrottle = mysqlTable("login_throttle", {
  key: varchar("key", { length: 64 }).primaryKey(),
  attempts: int("attempts").default(0).notNull(),
  firstAttemptAt: bigint("first_attempt_at", { mode: "number" }).notNull(), // epoch ms
  lockedUntil: bigint("locked_until", { mode: "number" }), // epoch ms, null when not locked
});

/**
 * Audit log: who did what and when. Never holds passwords or their hashes. Entries older than the retention period are
 * archived to files and removed (src/lib/audit-retention.ts).
 */
export const auditLog = mysqlTable("audit_log", {
  id: int("id").primaryKey().autoincrement(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  actorId: int("actor_id"),
  actorName: text("actor_name"),
  /** What happened, as `entity.verb`, for example `plan.update` or `login.locked`. */
  action: varchar("action", { length: 255 }).notNull(), // e.g. plan.update, login.locked
  entity: varchar("entity", { length: 255 }), // e.g. plan, goal, employee
  entityId: int("entity_id"),
  /** JSON text with the details of the action; never contains secrets. */
  details: text("details"), // JSON string
});

/** Password recovery links: valid for one hour, sent by email. Only the SHA-256 of the token is stored. */
export const passwordResetTokens = mysqlTable("password_reset_tokens", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(), // epoch ms
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Sessions: one row per sign-in, so a single session can be ended at once. Only the SHA-256 of the session id is stored
 * (see src/lib/sessions.ts).
 */
export const sessions = mysqlTable("sessions", {
  id: int("id").primaryKey().autoincrement(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  employeeId: int("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSeenAt: bigint("last_seen_at", { mode: "number" }).notNull(), // epoch ms
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(), // epoch ms
  userAgent: varchar("user_agent", { length: 255 }),
  ip: varchar("ip", { length: 45 }),
});

/**
 * Single sign-on identities: which person a sign-in at the identity provider belongs to. `subject` is the provider's stable
 * id for the person (Entra ID: the object id, `oid`), never the email. A person has one identity per issuer.
 */
export const ssoIdentities = mysqlTable(
  "sso_identities",
  {
    id: int("id").primaryKey().autoincrement(),
    employeeId: int("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    issuer: varchar("issuer", { length: 255 }).notNull(),
    subject: varchar("subject", { length: 255 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    lastLoginAt: bigint("last_login_at", { mode: "number" }), // epoch ms
  },
  (t) => [uniqueIndex("sso_identity_unique").on(t.issuer, t.subject), uniqueIndex("sso_identity_employee").on(t.employeeId, t.issuer)]
);

/** Drizzle relations: a department has many employees. */
export const departmentsRelations = relations(departments, ({ many }) => ({
  employees: many(employees),
}));

/** Drizzle relations: an employee belongs to a department and has plans and competency assessments. */
export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  developmentPlans: many(developmentPlans),
  competencies: many(employeeCompetencies),
}));

/** Drizzle relations: a plan belongs to an employee and has goals and reviews. */
export const developmentPlansRelations = relations(developmentPlans, ({ one, many }) => ({
  employee: one(employees, {
    fields: [developmentPlans.employeeId],
    references: [employees.id],
  }),
  goals: many(planGoals),
  reviews: many(planReviews),
}));

/** Drizzle relations: a goal belongs to a plan. */
export const planGoalsRelations = relations(planGoals, ({ one }) => ({
  plan: one(developmentPlans, {
    fields: [planGoals.planId],
    references: [developmentPlans.id],
  }),
}));

/** Drizzle relations: a review belongs to a plan. */
export const planReviewsRelations = relations(planReviews, ({ one }) => ({
  plan: one(developmentPlans, {
    fields: [planReviews.planId],
    references: [developmentPlans.id],
  }),
}));

/** Drizzle relations: an assessment belongs to an employee and to a competency. */
export const employeeCompetenciesRelations = relations(employeeCompetencies, ({ one }) => ({
  employee: one(employees, {
    fields: [employeeCompetencies.employeeId],
    references: [employees.id],
  }),
  competency: one(competencies, {
    fields: [employeeCompetencies.competencyId],
    references: [competencies.id],
  }),
}));

// MariaDB LONGBLOB column for the stored documents (Drizzle has no built-in one).
const longblob = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "longblob";
  },
});

/**
 * The potential assessment: one PDF or Word document per person, stored in the database itself so that every app instance sees it
 * (see src/lib/potential-assessment.ts).
 */
export const potentialAssessments = mysqlTable("potential_assessments", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id")
    .notNull()
    .unique()
    .references(() => employees.id, { onDelete: "cascade" }),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 100 }).notNull(),
  size: int("size").notNull(), // bytes
  content: longblob("content").notNull(),
  uploadedBy: int("uploaded_by"), // employee id of whoever attached it
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
});

/**
 * Notifications for a person: the bell in the app, and an email unless they switched it off.
 * (`employee_id`, `dedupe_key`) is unique: whichever instance or run notices an event first creates the row and the others
 * find it there, so nothing is notified twice (see src/lib/notifications.ts).
 */
export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id").primaryKey().autoincrement(),
    employeeId: int("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /**
     * `sign_requested`, `sign_waiting`, `plan_started`, `plan_due_soon`, `plan_overdue` or `checkin_late` (see src/lib/notification-rules.ts).
     */
    kind: varchar("kind", { length: 40 }).notNull(), // sign_requested | sign_waiting | plan_started | plan_due_soon | plan_overdue | checkin_late
    planId: int("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }),
    dedupeKey: varchar("dedupe_key", { length: 160 }).notNull(),
    params: text("params"), // JSON: what the text needs (plan title, date, days, name)
    createdAt: timestamp("created_at").defaultNow().notNull(),
    readAt: timestamp("read_at"),
    /**
     * Null = not tried yet; `sent`, `failed`, `skipped` (the person switched emails off) or `queued` (waits for the next summary).
     */
    emailStatus: varchar("email_status", { length: 16 }), // null = not tried yet, sent | failed | skipped
    /**
     * The Microsoft Teams alert: null = not tried (the integration is off, or the notification is older than it); `sent`,
     * `failed` (the reason is in the server log) or `skipped` (the person switched Teams alerts off).
     */
    teamsStatus: varchar("teams_status", { length: 16 }),
  },
  (t) => [
    uniqueIndex("notifications_employee_dedupe").on(t.employeeId, t.dedupeKey),
    index("notifications_employee_created").on(t.employeeId, t.createdAt),
  ]
);

/**
 * Talent ratings of one person (9-box and flight risk), one row per person; changes are traced in the audit log.
 * Every scale is 1-3 and may be empty: the person is in the 9-box when performance and potential are both set.
 */
export const talentAssessments = mysqlTable("talent_assessments", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id")
    .notNull()
    .unique()
    .references(() => employees.id, { onDelete: "cascade" }),
  performance: int("performance"), // 1 low, 2 medium, 3 high
  potential: int("potential"), // 1 low, 2 medium, 3 high
  /** How likely the person is to leave: 1 low, 2 medium, 3 high. */
  flightRisk: int("flight_risk"), // how likely the person is to leave: 1 low, 2 medium, 3 high
  /** How much it would hurt if the person left: 1 low, 2 medium, 3 high. */
  lossImpact: int("loss_impact"), // how much leaving would hurt: 1 low, 2 medium, 3 high
  notes: text("notes"),
  updatedBy: int("updated_by"), // employee id of whoever rated last
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Talent pools (optional feature): named groups of people to develop together. */
export const talentPools = mysqlTable("talent_pools", {
  id: int("id").primaryKey().autoincrement(),
  name: varchar("name", { length: 150 }).notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Who is in which talent pool (a person once per pool). */
export const talentPoolMembers = mysqlTable(
  "talent_pool_members",
  {
    id: int("id").primaryKey().autoincrement(),
    poolId: int("pool_id")
      .notNull()
      .references(() => talentPools.id, { onDelete: "cascade" }),
    employeeId: int("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("talent_pool_members_unique").on(t.poolId, t.employeeId)]
);

/** Key roles (optional feature: succession planning), with the current holder. */
export const keyRoles = mysqlTable("key_roles", {
  id: int("id").primaryKey().autoincrement(),
  title: varchar("title", { length: 200 }).notNull(),
  departmentId: int("department_id").references(() => departments.id, { onDelete: "set null" }),
  description: text("description"),
  incumbentId: int("incumbent_id").references(() => employees.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * The possible successors of a key role, with how soon each is ready (`ready_now`, `1_2_years`, `3_plus_years`).
 */
export const successionCandidates = mysqlTable(
  "succession_candidates",
  {
    id: int("id").primaryKey().autoincrement(),
    roleId: int("role_id")
      .notNull()
      .references(() => keyRoles.id, { onDelete: "cascade" }),
    employeeId: int("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    readiness: varchar("readiness", { length: 20 }).notNull(), // ready_now | 1_2_years | 3_plus_years
    notes: text("notes"),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("succession_candidates_unique").on(t.roleId, t.employeeId)]
);

/**
 * 1:1 meetings between a person and their manager, with the shared notes. Read by the person, their manager and
 * HR / administrators; written by the two participants (see src/lib/one-to-one.ts).
 */
export const oneToOneMeetings = mysqlTable(
  "one_to_one_meetings",
  {
    id: int("id").primaryKey().autoincrement(),
    employeeId: int("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    heldOn: varchar("held_on", { length: 10 }).notNull(), // day, YYYY-MM-DD
    topic: varchar("topic", { length: 200 }).notNull(),
    notes: text("notes"), // shared notes
    nextSteps: text("next_steps"),
    createdBy: int("created_by").references(() => employees.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("one_to_one_employee_idx").on(t.employeeId, t.heldOn)]
);

/**
 * A participant's private note on a meeting: only its author ever reads it, not even HR or administrators. One per author and meeting.
 */
export const oneToOnePrivateNotes = mysqlTable(
  "one_to_one_private_notes",
  {
    id: int("id").primaryKey().autoincrement(),
    meetingId: int("meeting_id")
      .notNull()
      .references(() => oneToOneMeetings.id, { onDelete: "cascade" }),
    authorId: int("author_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("one_to_one_private_author_uq").on(t.meetingId, t.authorId)]
);

/**
 * Recognitions (kudos): a thank-you from one person to another. The giver chooses who sees it: everyone on the company board
 * (`public`) or only the recipient, their manager, HR and administrators (`restricted`); see src/lib/recognitions.ts.
 */
export const recognitions = mysqlTable(
  "recognitions",
  {
    id: int("id").primaryKey().autoincrement(),
    recipientId: int("recipient_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    giverId: int("giver_id").references(() => employees.id, { onDelete: "set null" }),
    message: text("message").notNull(),
    value: varchar("value", { length: 32 }), // teamwork, innovation, ... (optional)
    visibility: varchar("visibility", { length: 16 }).notNull(), // public | restricted
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("recognitions_recipient_idx").on(t.recipientId, t.createdAt), index("recognitions_visibility_idx").on(t.visibility, t.id), index("recognitions_giver_idx").on(t.giverId, t.createdAt)]
);

/**
 * Summaries written by the AI provider (off until an administrator enables it). A summary is kept only to avoid asking again for
 * the same thing: the key is the kind, the subject, the language and a hash of exactly what was sent, so a change in the data (or a
 * caller who sees less) never gets an old text. Removed after 30 days by the cleanup.
 */
export const aiSummaries = mysqlTable(
  "ai_summaries",
  {
    id: int("id").primaryKey().autoincrement(),
    kind: varchar("kind", { length: 16 }).notNull(), // plan | meeting | path
    /** Plan id, meeting id or employee id, depending on `kind` (`plan`, `meeting`, `path`). */
    subjectId: int("subject_id").notNull(), // plan id, meeting id or employee id, by kind
    language: varchar("language", { length: 8 }).notNull(),
    inputHash: varchar("input_hash", { length: 64 }).notNull(),
    text: text("text").notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    model: varchar("model", { length: 100 }).notNull(),
    createdBy: int("created_by").references(() => employees.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("ai_summaries_key_uq").on(t.kind, t.subjectId, t.language, t.inputHash), index("ai_summaries_created_idx").on(t.createdAt), index("ai_summaries_user_idx").on(t.createdBy, t.createdAt)]
);

/**
 * API keys of the public API (/api/v1): one row per key, created by an administrator. Only the SHA-256 of the key is stored
 * (the key itself is shown once, at creation); `keyPrefix` is the first characters, to recognise a key in the list.
 * `scopes` is a comma separated list (see API_SCOPES in src/lib/api-keys.ts). A key stops working when it is revoked
 * (`revokedAt`) or past `expiresAt`; both and `lastUsedAt` are epoch ms. Deleting its creator keeps the key.
 */
export const apiKeys = mysqlTable("api_keys", {
  id: int("id").primaryKey().autoincrement(),
  name: varchar("name", { length: 120 }).notNull(),
  keyPrefix: varchar("key_prefix", { length: 16 }).notNull(),
  keyHash: varchar("key_hash", { length: 64 }).notNull().unique(),
  scopes: text("scopes").notNull(),
  createdBy: int("created_by").references(() => employees.id, { onDelete: "set null" }),
  createdByName: text("created_by_name"),
  expiresAt: bigint("expires_at", { mode: "number" }),
  lastUsedAt: bigint("last_used_at", { mode: "number" }),
  revokedAt: bigint("revoked_at", { mode: "number" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Outgoing webhooks: an address the app calls when something happens to a development plan.
 * - `kind` is "generic" (a JSON body signed with HMAC-SHA256 using the secret) or "teams" (an Adaptive Card for a Microsoft
 *   Teams channel workflow; the address itself is the credential, so no signature is sent).
 * - `secretEnc` is the signing secret encrypted with a key derived from SESSION_SECRET (see src/lib/webhook-secret.ts);
 *   it stays null for a Teams webhook. `events` is a comma separated list of event types (see src/lib/webhooks.ts).
 * - `lastStatus` / `lastDeliveryAt` summarise the latest attempt for the list; the details are in `webhook_deliveries`.
 */
export const webhooks = mysqlTable("webhooks", {
  id: int("id").primaryKey().autoincrement(),
  name: varchar("name", { length: 120 }).notNull(),
  kind: varchar("kind", { length: 16 }).notNull(),
  url: varchar("url", { length: 1000 }).notNull(),
  secretEnc: text("secret_enc"),
  events: text("events").notNull(),
  active: boolean("active").default(true).notNull(),
  createdBy: int("created_by").references(() => employees.id, { onDelete: "set null" }),
  createdByName: text("created_by_name"),
  lastStatus: varchar("last_status", { length: 16 }),
  lastDeliveryAt: bigint("last_delivery_at", { mode: "number" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * One event to deliver to one webhook. `eventKey` identifies the event (the dedupe key of the notification that caused it), so
 * the same event is queued once per webhook however many instances or people notice it (unique with `webhook_id`).
 * `status`: pending (waiting for `next_attempt_at`), sent, failed (attempts used up; an administrator can retry it).
 * Deleted with its webhook; old ones are removed by the maintenance run.
 */
export const webhookDeliveries = mysqlTable(
  "webhook_deliveries",
  {
    id: int("id").primaryKey().autoincrement(),
    webhookId: int("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    eventKey: varchar("event_key", { length: 191 }).notNull(),
    eventType: varchar("event_type", { length: 48 }).notNull(),
    payload: text("payload").notNull(),
    status: varchar("status", { length: 16 }).default("pending").notNull(),
    attempts: int("attempts").default(0).notNull(),
    nextAttemptAt: bigint("next_attempt_at", { mode: "number" }).notNull(),
    lastCode: int("last_code"),
    lastError: varchar("last_error", { length: 300 }),
    deliveredAt: bigint("delivered_at", { mode: "number" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("webhook_deliveries_event_idx").on(t.webhookId, t.eventKey),
    index("webhook_deliveries_due_idx").on(t.status, t.nextAttemptAt),
  ]
);

/**
 * The personal calendar link of a person (an iCalendar feed that Outlook or any calendar app subscribes to). One per person:
 * making a new one replaces the old. Only the SHA-256 of the secret in the link is stored, so the link cannot be read back.
 * Deleted with the person.
 */
export const calendarFeeds = mysqlTable("calendar_feeds", {
  id: int("id").primaryKey().autoincrement(),
  employeeId: int("employee_id")
    .notNull()
    .unique()
    .references(() => employees.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  lastFetchedAt: bigint("last_fetched_at", { mode: "number" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
