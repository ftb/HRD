export interface Department {
  id: number;
  name: string;
  code: string;
  budget: number;
  description?: string | null;
  icon?: string | null;
  headcount?: number;
  plansCount?: number;
  totalBudgetSpent?: number;
  avgCompletion?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type RoleType = "administrator" | "hr_development" | "hr" | "manager" | "employee";
export type SupportedLocale = "en" | "es" | "fr" | "de" | "it";

export interface WorkExperienceItem {
  id: string;
  title: string;
  company: string;
  location?: string;
  period: string; // e.g. "2023 - Present"
  current?: boolean;
  description: string;
  achievements?: string[];
}

export interface EducationItem {
  id: string;
  degree: string; // e.g. "B.S. in Computer Science"
  institution: string; // e.g. "Stanford University"
  year: string; // e.g. "2018 - 2022"
  gradeHonors?: string;
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer: string;
  issueDate: string;
  credentialId?: string;
  credentialUrl?: string;
}

export interface SpokenLanguageItem {
  id: string;
  language: string;
  proficiency: "Native" | "Fluent" | "Professional" | "Intermediate" | "Elementary";
}

export interface Employee {
  id: number;
  name: string;
  email: string;
  role?: RoleType;
  mustChangePassword?: boolean;
  /** Epoch ms when the identity provider switched the account off; null/absent = active. */
  deactivatedAt?: number | null;
  preferredLanguage?: SupportedLocale;
  departmentId: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  title: string;
  level: string;
  managerId?: number | null;
  managerName?: string | null;
  avatarUrl?: string | null;
  hireDate?: string | null;
  bio?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  workExperience?: string | null;
  education?: string | null;
  certifications?: string | null;
  skills?: string | null;
  spokenLanguages?: string | null;
  status: string;
  plansCount?: number;
  activePlan?: DevelopmentPlan | null;
  competencies?: EmployeeCompetency[];
  developmentPlans?: DevelopmentPlan[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SystemSetting {
  id: number;
  key: string;
  value: string;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Competency {
  id: number;
  name: string;
  category: "Technical" | "Leadership" | "Communication" | "Strategic" | "Execution" | string;
  description: string;
  benchmarks?: string | null;
  assessedEmployeesCount?: number;
  avgCurrentScore?: number;
  avgTargetScore?: number;
  gapScore?: number;
  /** Active switch and validity days (YYYY-MM-DD); inUse / validityStatus are worked out by the server for today. */
  active?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  inUse?: boolean;
  validityStatus?: "in_use" | "inactive" | "scheduled" | "expired";
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeCompetency {
  id: number;
  competencyId: number;
  name: string;
  category: string;
  description: string;
  currentScore: number;
  targetScore: number;
  notes?: string | null;
  lastAssessedDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlanGoal {
  id: number;
  planId: number;
  title: string;
  frameworkCategory: "experiential_70" | "social_20" | "formal_10" | "self_learning";
  description?: string | null;
  targetDate?: string | null;
  status: "not_started" | "in_progress" | "completed";
  priority: "low" | "medium" | "high";
  successCriteria?: string | null;
  evidenceNotes?: string | null;
  estimatedHours: number;
  cost: number;
  /** Self-learning only: what to read, watch or listen to. */
  resourceType?: "book" | "film" | "video" | "podcast" | null;
  resourceCreator?: string | null;
  resourceUrl?: string | null;
  /** The key result (OKR) this goal contributes to; null when none. */
  keyResultId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlanReview {
  id: number;
  planId: number;
  reviewerName: string;
  reviewerRole: string;
  reviewDate: string;
  overallRating: "Exceeding Expectations" | "On Track" | "Needs Attention" | "Blocked" | string;
  keyAchievements?: string | null;
  feedback: string;
  employeeReflections?: string | null;
  nextMilestones?: string | null;
  status: string;
  planTitle?: string;
  employeeName?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** What the signed-in user may do on one plan. Computed by the server (src/lib/plan-permissions.ts). */
export interface PlanPermissions {
  canView: boolean;
  /** Mark goals as not started / in progress / completed. */
  canUpdateProgress: boolean;
  canSignAsEmployee: boolean;
  canSignAsManager: boolean;
  /** Change the plan status (draft, in progress, under review, ...). */
  canChangeStatus: boolean;
  canAddReview: boolean;
  /** Plan fields, budget, vision, adding/editing/deleting goals: HR and administrators, while the plan is a draft or under review. */
  canEditPlan: boolean;
  /** The plan is under review: only HR and administrators can act on it. */
  underReview: boolean;
  /** The plan is completed (closed): employee and manager can only read it; HR and administrators can reopen it. */
  closed: boolean;
  /** HR or an administrator who could edit the plan once it is put under review (it has started). */
  needsReviewToEdit: boolean;
}

export interface DevelopmentPlan {
  id: number;
  employeeId: number;
  title: string;
  period: string;
  targetRole: string;
  status: "draft" | "in_progress" | "under_review" | "completed" | "needs_attention";
  priority: "low" | "medium" | "high";
  careerVision?: string | null;
  strengths?: string | null;
  areasForGrowth?: string | null;
  budgetAllocated: number;
  budgetSpent: number;
  mentorName?: string | null;
  mentorTitle?: string | null;
  completionPercentage: number;
  startDate?: string | null;
  targetCompletionDate?: string | null;
  managerSignoff: boolean;
  employeeSignoff: boolean;
  /** Epoch ms of each signature; null while pending or when signed before the date was recorded. */
  managerSignedAt?: number | null;
  employeeSignedAt?: number | null;
  createdAt: string;
  updatedAt: string;
  // Joined fields
  employeeName?: string;
  employeeEmail?: string;
  employeeTitle?: string;
  employeeLevel?: string;
  employeeAvatar?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  totalGoals?: number;
  completedGoals?: number;
  goals?: PlanGoal[];
  reviews?: PlanReview[];
  competencies?: EmployeeCompetency[];
  calculatedBudgetSpent?: number;
  permissions?: PlanPermissions;
}

export interface TrainingCourse {
  id: number;
  title: string;
  provider: string;
  category: string;
  frameworkCategory: string;
  durationHours: number;
  cost: number;
  level: string;
  description: string;
  skillsCovered?: string | null;
  certificationOffered: boolean;
  url?: string | null;
  /** Active switch and validity days (YYYY-MM-DD); inUse / validityStatus are worked out by the server for today. */
  active?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  inUse?: boolean;
  validityStatus?: "in_use" | "inactive" | "scheduled" | "expired";
  createdAt?: string;
  updatedAt?: string;
}

export interface CareerBlueprint {
  id: number;
  name: string;
  targetRole: string;
  departmentName: string;
  period: string;
  careerVision?: string | null;
  strengths?: string | null;
  areasForGrowth?: string | null;
  budgetAllocated: number;
  goalsJson: string;
  goals?: Array<{
    title: string;
    frameworkCategory: "experiential_70" | "social_20" | "formal_10" | "self_learning";
    description: string;
    priority: "low" | "medium" | "high";
    estimatedHours: number;
    cost: number;
    successCriteria: string;
    /** Self-learning only, all optional. */
    resourceType?: "book" | "film" | "video" | "podcast" | null;
    resourceCreator?: string | null;
    resourceUrl?: string | null;
  }>;
  /** Active switch and validity days (YYYY-MM-DD); inUse / validityStatus are worked out by the server for today. */
  active?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  inUse?: boolean;
  validityStatus?: "in_use" | "inactive" | "scheduled" | "expired";
  createdAt?: string;
  updatedAt?: string;
}

export interface TargetRole {
  id: number;
  title: string;
  department: string;
  level: string;
  coreCompetencies?: string | null;
  benchmarkTargetScore: number;
  targetAnnualBudget: number;
  experienceYears?: string | null;
  description?: string | null;
  /** Active switch and validity days (YYYY-MM-DD); inUse / validityStatus are worked out by the server for today. */
  active?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  inUse?: boolean;
  validityStatus?: "in_use" | "inactive" | "scheduled" | "expired";
  createdAt?: string;
  updatedAt?: string;
}

export interface AnalyticsData {
  totalEmployees: number;
  totalPlans: number;
  activePlans: number;
  completedPlans: number;
  totalBudgetAllocated: number;
  totalBudgetSpent: number;
  avgCompletion: number;
  frameworkStats: {
    experiential: { total: number; completed: number };
    social: { total: number; completed: number };
    formal: { total: number; completed: number };
    selfLearning: { total: number; completed: number; byType: Record<"book" | "film" | "video" | "podcast", number> };
  };
  statusCounts: {
    in_progress: number;
    under_review: number;
    completed: number;
    draft: number;
  };
  /** Plans still in draft (waiting for the signatures that start them). */
  draftPlans: number;
  /** Running plans past their planned end date. */
  overduePlans: number;
  /** The most late of them, first (at most 8). */
  overduePlanList: Array<{
    id: number;
    title: string;
    employeeName: string;
    departmentName: string;
    status: string;
    targetCompletionDate?: string | null;
    daysLate: number;
    completionPercentage: number;
  }>;
  departmentBreakdown: Array<{
    id: number;
    name: string;
    code: string;
    budget: number;
    headcount: number;
    plansCount: number;
    budgetSpent: number;
    budgetAllocated: number;
    avgCompletion: number;
  }>;
  skillGaps: Array<{
    id: number;
    name: string;
    category: string;
    avgCurrent: number;
    avgTarget: number;
    gap: number;
    evaluatedEmployees: number;
  }>;
  recentReviews: PlanReview[];
}
