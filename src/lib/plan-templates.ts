/**
 * A ready-made plan (role, vision, budget and goals) from which a new plan can be started.
 */
export interface PlanTemplate {
  id: string;
  name: string;
  targetRole: string;
  departmentName: string;
  period: string;
  careerVision: string;
  strengths: string;
  areasForGrowth: string;
  budgetAllocated: number;
  goals: Array<{
    title: string;
    frameworkCategory: "experiential_70" | "social_20" | "formal_10";
    description: string;
    priority: "low" | "medium" | "high";
    estimatedHours: number;
    cost: number;
    successCriteria: string;
  }>;
}

/**
 * The built-in plan templates.
 */
export const PLAN_TEMPLATES: PlanTemplate[] = [
  {
    id: "tech-lead",
    name: "Senior Engineer ➔ Technical Lead",
    targetRole: "Technical Lead / Staff Engineer",
    departmentName: "Engineering & Tech",
    period: "H1-H2 2026",
    careerVision: "Transition from building standalone features to driving architectural vision, championing engineering standards, and mentoring junior to mid-level engineers.",
    strengths: "Deep coding proficiency, system design fundamentals, high velocity delivery.",
    areasForGrowth: "Delegating implementation tasks, managing technical debt roadmaps, facilitating RFC cross-team reviews.",
    budgetAllocated: 2500,
    goals: [
      {
        title: "Lead cross-service asynchronous event bus architecture overhaul",
        frameworkCategory: "experiential_70",
        description: "Author architecture RFC, run review with senior architects, and pilot migration on staging cluster.",
        priority: "high",
        estimatedHours: 50,
        cost: 0,
        successCriteria: "RFC approved by Tech Board with zero blocking architectural objections.",
      },
      {
        title: "Bi-weekly 1:1 technical mentorship for 2 junior engineers",
        frameworkCategory: "social_20",
        description: "Review their pull requests, teach debugging methodologies, and help them unblock complex tickets.",
        priority: "medium",
        estimatedHours: 24,
        cost: 0,
        successCriteria: "Mentees successfully ship 2 features without direct intervention.",
      },
      {
        title: "AWS Certified Solutions Architect Professional Exam",
        frameworkCategory: "formal_10",
        description: "Complete cloud architecture modules and pass official certification exam.",
        priority: "high",
        estimatedHours: 40,
        cost: 850,
        successCriteria: "Official passing certification score >= 750.",
      },
      {
        title: "Shadow VP of Engineering in quarterly technical debt prioritization",
        frameworkCategory: "social_20",
        description: "Participate in executive planning discussions and draft engineering maintenance trade-offs.",
        priority: "low",
        estimatedHours: 12,
        cost: 0,
        successCriteria: "Submit prioritized technical debt matrix adopted into Q3 roadmap.",
      },
    ],
  },
  {
    id: "product-lead",
    name: "Product Manager ➔ Senior Product Manager",
    targetRole: "Senior Product Manager",
    departmentName: "Product & Design",
    period: "Annual 2026",
    careerVision: "Own full core conversion funnel, develop multi-quarter product roadmaps aligned with enterprise ARR goals, and institutionalize data experimentation.",
    strengths: "Customer discovery interviews, agile sprint execution, high UX empathy.",
    areasForGrowth: "Quantitative cohort analysis, financial unit economics modeling, executive pitch presentations.",
    budgetAllocated: 3000,
    goals: [
      {
        title: "Overhaul customer onboarding funnel to drive +10% activation",
        frameworkCategory: "experiential_70",
        description: "Coordinate cross-functional squad of engineering, UX design, and marketing to test 3 activation hypotheses.",
        priority: "high",
        estimatedHours: 60,
        cost: 0,
        successCriteria: "Statistically significant lift in 14-day retention metrics.",
      },
      {
        title: "Reforge Product Strategy Cohort",
        frameworkCategory: "formal_10",
        description: "Enroll in premier 6-week cohort on retention loops, defensibility, and feature monetization.",
        priority: "high",
        estimatedHours: 24,
        cost: 1995,
        successCriteria: "Deliver and present capstone strategic synthesis to Director of Product.",
      },
      {
        title: "Executive Shadowing with Chief Product Officer",
        frameworkCategory: "social_20",
        description: "Attend monthly board prep and executive committee meetings to observe corporate strategic debate.",
        priority: "medium",
        estimatedHours: 15,
        cost: 0,
        successCriteria: "Produce 3 executive briefing memos with action items.",
      },
    ],
  },
  {
    id: "first-time-manager",
    name: "Individual Contributor ➔ First-Time People Manager",
    targetRole: "Engineering / Team Manager",
    departmentName: "Engineering & Tech",
    period: "H1 2026",
    careerVision: "Transition successfully into frontline people management, fostering high psychological safety, conducting impactful 1:1s, and guiding career growth for 5 direct reports.",
    strengths: "Strong individual performance, dependable delivery, approachable team player.",
    areasForGrowth: "Performance feedback delivery, resolving interpersonal friction, shifting from 'doing' to 'enabling'.",
    budgetAllocated: 2200,
    goals: [
      {
        title: "Conduct structured bi-weekly 1:1s and quarterly career check-ins",
        frameworkCategory: "experiential_70",
        description: "Implement agenda-driven 1-on-1s focused on goals, unblocking, and emotional wellness.",
        priority: "high",
        estimatedHours: 35,
        cost: 0,
        successCriteria: "100% completion of scheduled 1:1s with 90%+ positive team engagement survey.",
      },
      {
        title: "Executive Leadership & People Management Workshop",
        frameworkCategory: "formal_10",
        description: "Complete intensive manager fundamentals course covering delegation, coaching, and compliance.",
        priority: "high",
        estimatedHours: 32,
        cost: 1650,
        successCriteria: "Course completion certificate and implementation of 3 coaching frameworks.",
      },
      {
        title: "Join Monthly People Ops 'New Manager Peer Circle'",
        frameworkCategory: "social_20",
        description: "Meet with senior leaders and fellow new managers to discuss tricky management scenarios.",
        priority: "medium",
        estimatedHours: 12,
        cost: 0,
        successCriteria: "Present 1 case study on team workload re-balancing.",
      },
    ],
  },
  {
    id: "people-ops-lead",
    name: "HR Specialist ➔ Strategic People Partner",
    targetRole: "People Operations Business Partner",
    departmentName: "People & Talent (HR)",
    period: "Annual 2026",
    careerVision: "Become a trusted advisor to business leaders, using workforce analytics and talent frameworks to elevate retention, internal mobility, and manager effectiveness.",
    strengths: "Empathetic communication, employee relations, company culture champion.",
    areasForGrowth: "Data analytics (SQL, retention modeling), executive business case presentation, compensation structuring.",
    budgetAllocated: 2000,
    goals: [
      {
        title: "Build and deploy company-wide Competency Matrix & IDP portal",
        frameworkCategory: "experiential_70",
        description: "Collaborate with all 6 department heads to roll out individualized growth roadmaps for all employees.",
        priority: "high",
        estimatedHours: 45,
        cost: 0,
        successCriteria: "90% company adoption within 90 days of launch.",
      },
      {
        title: "SHRM Strategic Talent Management & People Analytics Program",
        frameworkCategory: "formal_10",
        description: "Complete executive certification covering predictive attrition, 9-box grids, and compensation bands.",
        priority: "medium",
        estimatedHours: 20,
        cost: 950,
        successCriteria: "Pass certification exam and establish quarterly talent review rhythm.",
      },
      {
        title: "Cross-departmental partner shadowing with VP Finance & VP Sales",
        frameworkCategory: "social_20",
        description: "Understand the financial levers and revenue goals of business units to tailor talent programs.",
        priority: "medium",
        estimatedHours: 16,
        cost: 0,
        successCriteria: "Tailor custom hiring & development plan for Sales & Tech teams.",
      },
    ],
  },
];
