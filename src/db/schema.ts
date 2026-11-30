import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  boolean,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// 1. Departments Table
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  budget: integer("budget").default(25000).notNull(),
  description: text("description"),
  icon: text("icon").default("Briefcase").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 2. Employees Table
export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(), // scrypt hash, never plaintext
  role: text("role").default("employee").notNull(), // administrator, hr_director, manager, employee
  preferredLanguage: text("preferred_language").default("it").notNull(), // it, en, es, fr, de
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  level: text("level").default("Mid-Level").notNull(), // Junior, Mid-Level, Senior, Lead, Manager, Director
  managerId: integer("manager_id"),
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
  status: text("status").default("active").notNull(), // active, on_leave
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 3. System Settings Table
export const systemSettings = pgTable("system_settings", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 4. Competencies Framework Table
export const competencies = pgTable("competencies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(), // Technical, Leadership, Communication, Strategic, Execution
  description: text("description").notNull(),
  benchmarks: text("benchmarks"), // guidelines for levels 1-5
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 5. Employee Competency Assessments Table
export const employeeCompetencies = pgTable("employee_competencies", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  competencyId: integer("competency_id").references(() => competencies.id, { onDelete: "cascade" }).notNull(),
  currentScore: integer("current_score").default(1).notNull(), // 1 to 5
  targetScore: integer("target_score").default(4).notNull(), // 1 to 5
  notes: text("notes"),
  lastAssessedDate: text("last_assessed_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 6. Development Plans Table (70-20-10 Architecture)
export const developmentPlans = pgTable("development_plans", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  period: text("period").notNull(), // e.g. "Annual 2026", "H1 2026"
  targetRole: text("target_role").notNull(),
  status: text("status").default("in_progress").notNull(), // draft, in_progress, under_review, completed, needs_attention
  priority: text("priority").default("medium").notNull(), // high, medium, low
  careerVision: text("career_vision"),
  strengths: text("strengths"),
  areasForGrowth: text("areas_for_growth"),
  budgetAllocated: integer("budget_allocated").default(2000).notNull(),
  budgetSpent: integer("budget_spent").default(0).notNull(),
  mentorName: text("mentor_name"),
  mentorTitle: text("mentor_title"),
  completionPercentage: integer("completion_percentage").default(0).notNull(),
  startDate: text("start_date"),
  targetCompletionDate: text("target_completion_date"),
  managerSignoff: boolean("manager_signoff").default(false).notNull(),
  employeeSignoff: boolean("employee_signoff").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 7. Plan Goals Table (70% Experiential, 20% Social, 10% Formal)
export const planGoals = pgTable("plan_goals", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  frameworkCategory: text("framework_category").notNull(), // "experiential_70" | "social_20" | "formal_10"
  description: text("description"),
  targetDate: text("target_date"),
  status: text("status").default("not_started").notNull(), // "not_started" | "in_progress" | "completed"
  priority: text("priority").default("medium").notNull(), // "low" | "medium" | "high"
  successCriteria: text("success_criteria"),
  evidenceNotes: text("evidence_notes"),
  estimatedHours: integer("estimated_hours").default(10),
  cost: integer("cost").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 8. Plan Reviews Table
export const planReviews = pgTable("plan_reviews", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").references(() => developmentPlans.id, { onDelete: "cascade" }).notNull(),
  reviewerName: text("reviewer_name").notNull(),
  reviewerRole: text("reviewer_role").notNull(), // "Manager", "HR Business Partner", "Mentor"
  reviewDate: text("review_date").notNull(),
  overallRating: text("overall_rating").default("On Track").notNull(), // "Exceeding Expectations", "On Track", "Needs Attention", "Blocked"
  keyAchievements: text("key_achievements"),
  feedback: text("feedback").notNull(),
  employeeReflections: text("employee_reflections"),
  nextMilestones: text("next_milestones"),
  status: text("status").default("completed").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 9. Training Courses Catalog Table
export const trainingCourses = pgTable("training_courses", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  provider: text("provider").notNull(),
  category: text("category").notNull(), // Leadership, Tech & Engineering, Data & AI, Soft Skills, Agile & Project Mgmt
  frameworkCategory: text("framework_category").default("formal_10").notNull(),
  durationHours: integer("duration_hours").default(12).notNull(),
  cost: integer("cost").default(450).notNull(),
  level: text("level").default("Intermediate").notNull(), // Beginner, Intermediate, Advanced
  description: text("description").notNull(),
  skillsCovered: text("skills_covered"),
  certificationOffered: boolean("certification_offered").default(true).notNull(),
  url: text("url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 10. Career Blueprints Table (Templates)
export const careerBlueprints = pgTable("career_blueprints", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  targetRole: text("target_role").notNull(),
  departmentName: text("department_name").notNull(),
  period: text("period").default("Annual 2026").notNull(),
  careerVision: text("career_vision"),
  strengths: text("strengths"),
  areasForGrowth: text("areas_for_growth"),
  budgetAllocated: integer("budget_allocated").default(2500).notNull(),
  goalsJson: text("goals_json").notNull(), // JSON array string
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 11. Target Roles Table (Benchmarks)
export const targetRoles = pgTable("target_roles", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  department: text("department").notNull(),
  level: text("level").default("Senior").notNull(), // Junior, Mid-Level, Senior, Lead, Manager, Director
  coreCompetencies: text("core_competencies"),
  benchmarkTargetScore: integer("benchmark_target_score").default(4).notNull(), // 1 to 5
  targetAnnualBudget: integer("target_annual_budget").default(2500).notNull(),
  experienceYears: text("experience_years").default("3-5 years"),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Relations
export const departmentsRelations = relations(departments, ({ many }) => ({
  employees: many(employees),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  developmentPlans: many(developmentPlans),
  competencies: many(employeeCompetencies),
}));

export const developmentPlansRelations = relations(developmentPlans, ({ one, many }) => ({
  employee: one(employees, {
    fields: [developmentPlans.employeeId],
    references: [employees.id],
  }),
  goals: many(planGoals),
  reviews: many(planReviews),
}));

export const planGoalsRelations = relations(planGoals, ({ one }) => ({
  plan: one(developmentPlans, {
    fields: [planGoals.planId],
    references: [developmentPlans.id],
  }),
}));

export const planReviewsRelations = relations(planReviews, ({ one }) => ({
  plan: one(developmentPlans, {
    fields: [planReviews.planId],
    references: [developmentPlans.id],
  }),
}));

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
