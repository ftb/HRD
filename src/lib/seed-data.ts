import { db, pool } from "@/db";
import {
  departments,
  employees,
  competencies,
  employeeCompetencies,
  developmentPlans,
  planGoals,
  planReviews,
  trainingCourses,
  careerBlueprints,
  targetRoles,
  systemSettings,
  talentAssessments,
} from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { hashPassword } from "@/lib/password";
import { getSeedPassword } from "@/lib/demo-server";

/**
 * Thrown when a seed is requested while another one holds the lock.
 */
export class SeedInProgressError extends Error {
  constructor() {
    super("Seeding is already in progress");
    this.name = "SeedInProgressError";
  }
}

/**
 * Empties and reseeds the database. Only one seed can run at a time (across requests, server
 * processes and the seed script): a named MariaDB lock is held on a dedicated connection, and a
 * second caller gets SeedInProgressError instead of racing the first one (which caused duplicate
 * keys, foreign key failures and lock timeouts). The lock is released automatically if the
 * connection drops.
 */
export async function seedDatabase() {
  const lockConn = await pool.getConnection();
  try {
    const [rows] = await lockConn.query("SELECT GET_LOCK('hrd_seed', 0) AS acquired");
    if (!(rows as { acquired: number | null }[])[0]?.acquired) {
      throw new SeedInProgressError();
    }
    await runSeed();
  } finally {
    try {
      await lockConn.query("SELECT RELEASE_LOCK('hrd_seed')");
    } finally {
      lockConn.release();
    }
  }
}

/** Every table the seed empties. A test checks it against the schema, so a new table cannot be forgotten. */
export const SEED_WIPE_TABLES = [
  "ai_summaries",
  "recognitions",
  "one_to_one_private_notes",
  "one_to_one_meetings",
  "plan_reviews",
  "plan_key_results",
  "plan_objectives",
  "plan_goals",
  "development_plans",
  "employee_competencies",
  "competencies",
  "employees",
  "departments",
  "training_courses",
  "career_blueprints",
  "target_roles",
  "system_settings",
  "login_throttle",
  "audit_log",
  // Reloading the data gives employees new rows (and ids can repeat): nothing issued for the old ones may survive.
  "sessions",
  "password_reset_tokens",
  "sso_identities",
  "potential_assessments",
  "notifications",
  "talent_pool_members",
  "talent_pools",
  "succession_candidates",
  "key_roles",
  "talent_assessments",
  "api_keys",
  "webhook_deliveries",
  "webhooks",
  "calendar_feeds",
] as const;

/** Demo data: a signature given `days` after the plan's start date, at 09:00 UTC. */
const signedOn = (date: string, days: number) => Date.parse(`${date}T09:00:00Z`) + days * 86_400_000;

async function runSeed() {
  // Demo accounts share one password, stored hashed like any other.
  // In production it must be chosen explicitly; the well-known development default is never used there.
  const demoPassword = getSeedPassword();
  if (demoPassword.length < 8) {
    throw new Error("Set SEED_DEMO_PASSWORD (at least 8 characters) to seed the database in production");
  }
  const demoPasswordHash = await hashPassword(demoPassword);

  // Empty every table and reset auto-increment counters. Foreign key checks are a per-connection
  // setting, so everything runs inside one transaction (a single pooled connection).
  await db.transaction(async (tx) => {
    await tx.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
    try {
      for (const table of SEED_WIPE_TABLES) {
        await tx.execute(sql.raw(`TRUNCATE TABLE ${table}`));
      }
    } finally {
      // Always switch the checks back on: the connection returns to the pool, and a failed TRUNCATE
      // must not leave later requests running with foreign keys unenforced.
      await tx.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
    }
  });

  // 1. Departments
  await db
    .insert(departments)
    .values([
      {
        name: "Engineering & Tech",
        code: "ENG",
        budget: 45000,
        description: "Software engineering, infrastructure, architecture, and developer operations.",
        icon: "Cpu",
      },
      {
        name: "Product & Design",
        code: "PROD",
        budget: 32000,
        description: "Product strategy, user research, UX/UI design, and design systems.",
        icon: "Layers",
      },
      {
        name: "People & Talent (HR)",
        code: "HR",
        budget: 28000,
        description: "Human resources, talent acquisition, organizational development, and employee experience.",
        icon: "Users",
      },
      {
        name: "Sales & Client Growth",
        code: "SALES",
        budget: 38000,
        description: "Enterprise sales, client partnership, revenue operations, and account management.",
        icon: "TrendingUp",
      },
      {
        name: "Customer Success",
        code: "CS",
        budget: 20000,
        description: "Customer onboarding, client satisfaction, retention, and enablement.",
        icon: "HeartHandshake",
      },
      {
        name: "Finance & Operations",
        code: "FIN",
        budget: 22000,
        description: "Financial planning, accounting, legal compliance, and business operations.",
        icon: "DollarSign",
      },
    ]);

  const insertedDepts = await db.select().from(departments);

  const engId = insertedDepts.find((d) => d.code === "ENG")!.id;
  const prodId = insertedDepts.find((d) => d.code === "PROD")!.id;
  const hrId = insertedDepts.find((d) => d.code === "HR")!.id;
  const salesId = insertedDepts.find((d) => d.code === "SALES")!.id;
  const csId = insertedDepts.find((d) => d.code === "CS")!.id;
  const finId = insertedDepts.find((d) => d.code === "FIN")!.id;

  // 2. Competencies
  await db
    .insert(competencies)
    .values([
      {
        name: "Technical Architecture & Systems Design",
        category: "Technical",
        description: "Ability to design scalable, resilient, maintainable distributed systems and make sound tech trade-offs.",
        benchmarks: "1: Understands components; 3: Designs modular services; 5: Enterprise-wide architectural authority",
      },
      {
        name: "Stakeholder Communication & Influence",
        category: "Communication",
        description: "Articulating complex ideas with clarity to cross-functional teams, executives, and clients.",
        benchmarks: "1: Communicates with peers; 3: Leads department presentations; 5: Influences C-suite and company board",
      },
      {
        name: "People Leadership & Coaching",
        category: "Leadership",
        description: "Mentoring colleagues, conducting high-impact 1-on-1s, giving constructive feedback, and developing talent.",
        benchmarks: "1: Self-directed; 3: Active mentor; 5: Builds high-performing leaders across divisions",
      },
      {
        name: "Strategic Roadmapping & Prioritization",
        category: "Strategic",
        description: "Balancing short-term delivery with long-term strategic company bets and OKRs.",
        benchmarks: "1: Executes assigned tasks; 3: Owns quarterly team roadmaps; 5: Shapes multi-year business vision",
      },
      {
        name: "Data-Driven Decision Making",
        category: "Execution",
        description: "Synthesizing analytics, user metrics, and business data to drive validated initiatives.",
        benchmarks: "1: Uses dashboards; 3: Conducts deep cohort analyses; 5: Institutionalizes predictive data culture",
      },
      {
        name: "Cross-Functional Project Delivery",
        category: "Execution",
        description: "Driving complex projects across engineering, design, marketing, and legal on time and within scope.",
        benchmarks: "1: Delivers individual tasks; 3: Coordinates sprint teams; 5: Leads enterprise transformation programs",
      },
      {
        name: "Conflict Resolution & Negotiation",
        category: "Leadership",
        description: "Navigating disagreements with empathy, aligning misaligned priorities, and de-escalating friction.",
        benchmarks: "1: Avoids disputes; 3: Resolves peer disputes; 5: Resolves high-stakes commercial & inter-departmental conflicts",
      },
      {
        name: "Talent Development & Succession Planning",
        category: "Leadership",
        description: "Identifying future leaders, formulating personalized growth trajectories, and mitigating organizational risk.",
        benchmarks: "1: Focuses on own path; 3: Mentors direct reports; 5: Architects enterprise talent pipeline",
      },
    ]);

  const insertedCompetencies = await db.select().from(competencies);

  // 3. Training Courses Catalog
  await db
    .insert(trainingCourses)
    .values([
      {
        title: "Executive Leadership & People Management Intensive",
        provider: "Harvard Division of Continuing Education",
        category: "Leadership",
        frameworkCategory: "formal_10",
        durationHours: 32,
        cost: 1650,
        level: "Advanced",
        description: "High-impact workshop covering emotional intelligence, coaching frameworks, delegating with authority, and high-stakes feedback.",
        skillsCovered: "People Leadership, Coaching, Conflict Management, Executive Presence",
        certificationOffered: true,
        url: "https://harvard.edu/programs/executive-leadership",
      },
      {
        title: "AWS Certified Solutions Architect Professional",
        provider: "Amazon Web Services (AWS)",
        category: "Tech & Engineering",
        frameworkCategory: "formal_10",
        durationHours: 40,
        cost: 850,
        level: "Advanced",
        description: "Master modern cloud architecture, cost optimization, disaster recovery, security policies, and high-availability systems.",
        skillsCovered: "Cloud Architecture, Distributed Systems, High Availability, Security",
        certificationOffered: true,
        url: "https://aws.amazon.com/certification/solutions-architect-professional",
      },
      {
        title: "Reforge Product Strategy & Growth Cohort",
        provider: "Reforge",
        category: "Product & Strategy",
        frameworkCategory: "formal_10",
        durationHours: 24,
        cost: 1995,
        level: "Advanced",
        description: "Battle-tested product strategy frameworks from Silicon Valley top executives for scaling products and building competitive moats.",
        skillsCovered: "Strategic Roadmapping, Retention Loops, Monetization Strategy, Product Analytics",
        certificationOffered: true,
        url: "https://reforge.com/product-strategy",
      },
      {
        title: "Crucial Conversations for High-Stakes Workplace Scenarios",
        provider: "VitalSmarts Academy",
        category: "Communication",
        frameworkCategory: "formal_10",
        durationHours: 16,
        cost: 650,
        level: "Intermediate",
        description: "Practical dialogue tools for talking when stakes are high, opinions vary, and emotions run strong.",
        skillsCovered: "Conflict Resolution, Empathy, Stakeholder Communication, Negotiation",
        certificationOffered: true,
        url: "https://vitalsmarts.com/crucial-conversations",
      },
      {
        title: "Modern Data Analytics with SQL, Python & dbt",
        provider: "DataCamp for Enterprise",
        category: "Data & AI",
        frameworkCategory: "formal_10",
        durationHours: 30,
        cost: 490,
        level: "Intermediate",
        description: "Learn modern data stack techniques to automate pipelines, perform cohort retention analyses, and build automated reporting pipelines.",
        skillsCovered: "Data-Driven Decision Making, SQL, Business Intelligence, Data Modeling",
        certificationOffered: true,
        url: "https://datacamp.com/enterprise",
      },
      {
        title: "Strategic Talent Management & People Analytics",
        provider: "SHRM Executive Program",
        category: "Leadership",
        frameworkCategory: "formal_10",
        durationHours: 20,
        cost: 950,
        level: "Intermediate",
        description: "Frameworks for building employee retention programs, performance assessment matrices, and 9-box talent planning.",
        skillsCovered: "Talent Development, Succession Planning, Performance Management",
        certificationOffered: true,
        url: "https://shrm.org/talent-management",
      },
    ]);

  // 4. Employees
  await db
    .insert(employees)
    .values([
      {
        name: "Alex Rivera",
        email: "alex.rivera@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: engId,
        title: "Senior Fullstack Engineer",
        level: "Senior",
        managerName: "Sarah Jenkins (VP Engineering)",
        avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2023-03-15",
        bio: "Specializing in Next.js, Node.js microservices, and distributed cloud systems. Stepping into Technical Lead and Architecture governance.",
        phone: "+1 (415) 890-2341",
        location: "San Francisco, CA (Hybrid)",
        linkedinUrl: "https://linkedin.com/in/alexrivera-tech",
        githubUrl: "https://github.com/alexrivera-dev",
        portfolioUrl: "https://alexrivera.dev",
        workExperience: JSON.stringify([
          {
            id: "exp-1",
            title: "Senior Fullstack Engineer",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Mar 2023 - Present",
            current: true,
            description: "Architecting Next.js enterprise applications, Node.js event-driven microservices, and high-performance MariaDB databases. Mentoring engineers and driving RFC reviews.",
            achievements: [
              "Reduced p95 page latency by 38% by introducing Next.js Turbopack and server components",
              "Designed decoupled Kafka event bus replacing legacy sync HTTP calls",
              "Mentored 2 junior and 2 mid-level software engineers on cloud best practices"
            ]
          },
          {
            id: "exp-2",
            title: "Software Engineer II",
            company: "CloudScale Platforms Inc.",
            location: "San Jose, CA",
            period: "Aug 2020 - Feb 2023",
            current: false,
            description: "Built core multi-tenant dashboard and automated Kubernetes deployment pipeline for 200+ enterprise customers.",
            achievements: [
              "Developed high-throughput data sync service handling 15M records daily",
              "Awarded Engineering MVP Q3 2021 for zero-downtime database migration"
            ]
          },
          {
            id: "exp-3",
            title: "Associate Software Developer",
            company: "Innovate Apps Lab",
            location: "Berkeley, CA",
            period: "Jun 2018 - Jul 2020",
            current: false,
            description: "Developed React frontend components and RESTful API endpoints in Node.js/Express.",
            achievements: [
              "Built unified UI design system components adopted across 4 major products"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-1",
            degree: "B.S. in Computer Science & Engineering",
            institution: "University of California, Berkeley",
            year: "2014 - 2018",
            gradeHonors: "Magna Cum Laude, GPA 3.86"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-1",
            name: "AWS Certified Solutions Architect Professional",
            issuer: "Amazon Web Services (AWS)",
            issueDate: "Mar 2026",
            credentialId: "AWS-PSA-908124",
            credentialUrl: "https://aws.amazon.com/verification"
          },
          {
            id: "cert-2",
            name: "Certified Kubernetes Administrator (CKA)",
            issuer: "Linux Foundation & CNCF",
            issueDate: "Nov 2024",
            credentialId: "CKA-782103",
            credentialUrl: "https://cncf.io/certification"
          }
        ]),
        skills: JSON.stringify([
          "TypeScript",
          "React & Next.js",
          "Node.js",
          "MariaDB",
          "Docker & Kubernetes",
          "AWS Cloud Architecture",
          "System Design",
          "Microservices",
          "REST & GraphQL",
          "CI/CD & DevOps",
          "Kafka & RabbitMQ",
          "Team Mentorship"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-1", language: "English", proficiency: "Native" },
          { id: "lang-2", language: "Spanish", proficiency: "Fluent" },
          { id: "lang-3", language: "French", proficiency: "Intermediate" }
        ]),
        status: "active",
      },
      {
        name: "Sarah Jenkins",
        email: "sarah.jenkins@company.internal",
        password: demoPasswordHash,
        role: "manager",
        departmentId: engId,
        title: "VP of Engineering",
        level: "Director",
        managerName: "Jonathan Bell (Chief Executive)",
        avatarUrl: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2021-05-10",
        bio: "Leading 35+ engineers across core platforms, mentoring engineering leads and driving technical excellence.",
        phone: "+1 (415) 772-9104",
        location: "San Francisco, CA (Headquarters)",
        linkedinUrl: "https://linkedin.com/in/sarahjenkins-vp",
        githubUrl: "https://github.com/sjenkins-tech",
        portfolioUrl: "https://sarahjenkins.io",
        workExperience: JSON.stringify([
          {
            id: "exp-sj-1",
            title: "VP of Engineering",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "May 2021 - Present",
            current: true,
            description: "Directing 5 engineering squads (Platform, Infrastructure, Core Product, Mobile, QA). Overseeing engineering budget, hiring, promotion cycles, and technical roadmaps.",
            achievements: [
              "Scaled engineering organization from 12 to 38 engineers with 96% retention rate",
              "Architected 99.99% SLA cloud platform serving enterprise tier clients"
            ]
          },
          {
            id: "exp-sj-2",
            title: "Director of Software Engineering",
            company: "AcroMetrics Cloud",
            location: "San Francisco, CA",
            period: "Jan 2017 - Apr 2021",
            current: false,
            description: "Managed 20 engineers building distributed analytics pipelines and developer APIs.",
            achievements: [
              "Spearheaded cloud migration from on-prem to AWS, slashing infrastructure overhead by 42%"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-sj-1",
            degree: "M.S. in Computer Science",
            institution: "Stanford University",
            year: "2013 - 2015",
            gradeHonors: "Distinction in Systems Research"
          },
          {
            id: "edu-sj-2",
            degree: "B.S. in Electrical Engineering & Computer Science",
            institution: "MIT",
            year: "2009 - 2013",
            gradeHonors: "Dean's List"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-sj-1",
            name: "Executive Leadership Certification",
            issuer: "Harvard Business School Executive Education",
            issueDate: "2023",
            credentialId: "HBS-EL-491",
            credentialUrl: "https://hbs.edu/credentials"
          }
        ]),
        skills: JSON.stringify([
          "Engineering Leadership",
          "Cloud Infrastructure",
          "Organizational Scaling",
          "Budget & Resource Allocation",
          "Architectural Governance",
          "Executive Mentorship",
          "Agile Transformation"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-sj-1", language: "English", proficiency: "Native" },
          { id: "lang-sj-2", language: "German", proficiency: "Professional" }
        ]),
        status: "active",
      },
      {
        name: "Priya Patel",
        email: "priya.patel@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: prodId,
        title: "Product Manager",
        level: "Mid-Level",
        managerName: "Marcus Vance (Director of Product)",
        avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2022-09-01",
        bio: "Leading core platform user experience and checkout funnel optimization. Focusing on data-driven prioritization and growth loops.",
        phone: "+1 (415) 612-4491",
        location: "San Francisco, CA (Hybrid)",
        linkedinUrl: "https://linkedin.com/in/priyapatel-pm",
        githubUrl: "https://github.com/priyapatel-prod",
        portfolioUrl: "https://priyapatel.pm",
        workExperience: JSON.stringify([
          {
            id: "exp-pp-1",
            title: "Product Manager",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Sep 2022 - Present",
            current: true,
            description: "Leading core conversion funnel, user onboarding redesign, and product analytics instrumentation.",
            achievements: [
              "Increased 14-day user activation rate by 18% with redesigned first-run experience",
              "Authored comprehensive PRDs for enterprise permissions and compliance reporting"
            ]
          },
          {
            id: "exp-pp-2",
            title: "Associate Product Manager",
            company: "SaaSGrowth Labs",
            location: "Mountain View, CA",
            period: "Jun 2020 - Aug 2022",
            current: false,
            description: "Managed sprint backlogs, customer discovery interviews, and feature release cycles.",
            achievements: [
              "Conducted 50+ discovery interviews with mid-market HR administrators"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-pp-1",
            degree: "B.A. in Economics & Cognitive Science",
            institution: "University of California, Davis",
            year: "2016 - 2020",
            gradeHonors: "Honors Graduate"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-pp-1",
            name: "Reforge Product Strategy Certificate",
            issuer: "Reforge",
            issueDate: "2024",
            credentialId: "REF-PS-710",
            credentialUrl: "https://reforge.com"
          }
        ]),
        skills: JSON.stringify([
          "Product Strategy",
          "PRD Authoring",
          "User Analytics",
          "SQL & Cohort Analysis",
          "A/B Testing",
          "Agile / Scrum"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-pp-1", language: "English", proficiency: "Native" },
          { id: "lang-pp-2", language: "Hindi", proficiency: "Fluent" }
        ]),
        status: "active",
      },
      {
        name: "Marcus Vance",
        email: "marcus.vance@company.internal",
        password: demoPasswordHash,
        role: "manager",
        departmentId: prodId,
        title: "Director of Product",
        level: "Director",
        managerName: "Claire Zhang (Chief Product Officer)",
        avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2021-01-10",
        bio: "Oversees 4 product teams. Mentoring mid-level PMs and driving the 2026 enterprise roadmap.",
        phone: "+1 (415) 789-3321",
        location: "San Francisco, CA (Headquarters)",
        linkedinUrl: "https://linkedin.com/in/marcusvance-director",
        githubUrl: "https://github.com/mvance-prod",
        portfolioUrl: "https://marcusvance.com",
        workExperience: JSON.stringify([
          {
            id: "exp-mv-1",
            title: "Director of Product",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Jan 2021 - Present",
            current: true,
            description: "Directing product managers across core suite, aligning roadmap with enterprise ARR targets.",
            achievements: [
              "Formulated 2026 enterprise product strategy adopted by executive board",
              "Coached 4 PMs to promotion readiness"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-mv-1",
            degree: "M.B.A. in Technology & Strategy",
            institution: "Carnegie Mellon University",
            year: "2014 - 2016",
            gradeHonors: "Dean's Commendation"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-mv-1",
            name: "Certified Scrum Product Owner (CSPO)",
            issuer: "Scrum Alliance",
            issueDate: "2022",
            credentialId: "CSPO-3910"
          }
        ]),
        skills: JSON.stringify([
          "Product Management",
          "Executive Roadmapping",
          "Market Sizing",
          "Team Coaching",
          "P&L Governance"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-mv-1", language: "English", proficiency: "Native" }
        ]),
        status: "active",
      },
      {
        name: "Elena Rostova",
        email: "elena.rostova@company.internal",
        password: demoPasswordHash,
        role: "hr",
        departmentId: hrId,
        title: "Director of People & Talent",
        level: "Director",
        managerName: "Jonathan Bell (Chief People Officer)",
        avatarUrl: "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2022-04-18",
        bio: "Spearheading talent development programs, onboarding excellence, and internal leadership coaching initiatives across the organization.",
        phone: "+1 (415) 555-0144",
        location: "San Francisco, CA (Headquarters)",
        linkedinUrl: "https://linkedin.com/in/elenarostova-hr",
        githubUrl: "",
        portfolioUrl: "https://talentforge.enterprise/people",
        workExperience: JSON.stringify([
          {
            id: "exp-er-1",
            title: "Director of People & Talent",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Apr 2022 - Present",
            current: true,
            description: "Leading organization capability architecture, 70-20-10 learning frameworks, and succession planning.",
            achievements: [
              "Designed enterprise Individual Development Plan (IDP) program reaching 94% adoption",
              "Boosted employee retention by 16% through tailored competency roadmaps"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-er-1",
            degree: "M.S. in Industrial & Labor Relations (HR)",
            institution: "Cornell University",
            year: "2015 - 2017",
            gradeHonors: "Summa Cum Laude"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-er-1",
            name: "SHRM Senior Certified Professional (SHRM-SCP)",
            issuer: "Society for Human Resource Management",
            issueDate: "2023",
            credentialId: "SHRM-SCP-9812"
          }
        ]),
        skills: JSON.stringify([
          "Talent Management",
          "People Analytics",
          "Succession Planning",
          "70-20-10 Learning Framework",
          "Executive Coaching",
          "DEI Leadership"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-er-1", language: "English", proficiency: "Fluent" },
          { id: "lang-er-2", language: "Italian", proficiency: "Native" }
        ]),
        status: "active",
      },
      {
        name: "David Kim",
        email: "david.kim@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: salesId,
        title: "Senior Enterprise Account Executive",
        level: "Senior",
        managerName: "Victoria Sterling (Head of Enterprise Sales)",
        avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2023-07-20",
        bio: "Top producer in Midwest & Western enterprise accounts. Developing skills in team coaching and strategic sales leadership.",
        phone: "+1 (312) 890-4411",
        location: "Chicago, IL (Remote)",
        linkedinUrl: "https://linkedin.com/in/davidkim-sales",
        githubUrl: "",
        portfolioUrl: "",
        workExperience: JSON.stringify([
          {
            id: "exp-dk-1",
            title: "Senior Enterprise Account Executive",
            company: "TalentForge Enterprise",
            location: "Chicago, IL",
            period: "Jul 2023 - Present",
            current: true,
            description: "Selling multi-year enterprise talent management subscriptions to Fortune 500 accounts.",
            achievements: [
              "Achieved 142% of annual quota in FY2024",
              "Closed two $120k+ ACV contracts in partnership with junior sales reps"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-dk-1",
            degree: "B.S. in Business Administration",
            institution: "Northwestern University",
            year: "2015 - 2019"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-dk-1",
            name: "Crucial Conversations for Negotiation",
            issuer: "VitalSmarts Academy",
            issueDate: "2026",
            credentialId: "VS-CC-2026"
          }
        ]),
        skills: JSON.stringify([
          "Enterprise Sales",
          "Contract Negotiation",
          "Pipeline Forecasting",
          "Team Mentorship",
          "Strategic Account Planning"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-dk-1", language: "English", proficiency: "Native" },
          { id: "lang-dk-2", language: "Korean", proficiency: "Fluent" }
        ]),
        status: "active",
      },
      {
        name: "Sofia Mendez",
        email: "sofia.mendez@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: csId,
        title: "Customer Success Lead",
        level: "Lead",
        managerName: "David Lee (VP Customer Experience)",
        avatarUrl: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2022-11-05",
        bio: "Championing client retention, executive sponsor cadence, and cross-functional bug resolution workflows.",
        phone: "+1 (415) 304-9912",
        location: "San Francisco, CA (Hybrid)",
        linkedinUrl: "https://linkedin.com/in/sofiamendez-cs",
        githubUrl: "",
        portfolioUrl: "",
        workExperience: JSON.stringify([
          {
            id: "exp-sm-1",
            title: "Customer Success Lead",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Nov 2022 - Present",
            current: true,
            description: "Managing top 25 high-ARR enterprise accounts and establishing customer onboarding playbooks.",
            achievements: [
              "Maintained 98.5% gross logo retention rate across assigned tier-1 accounts",
              "Standardized executive Quarterly Business Review (QBR) cadence"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-sm-1",
            degree: "B.A. in Communications",
            institution: "University of California, Los Angeles (UCLA)",
            year: "2017 - 2021"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-sm-1",
            name: "Customer Success Excellence Certification",
            issuer: "Gainsight Pulse Academy",
            issueDate: "2023",
            credentialId: "GS-CSM-442"
          }
        ]),
        skills: JSON.stringify([
          "Customer Retention",
          "Health Score Modeling",
          "Executive QBRs",
          "Escalation Management",
          "Cross-Functional Advocacy"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-sm-1", language: "English", proficiency: "Native" },
          { id: "lang-sm-2", language: "Spanish", proficiency: "Native" }
        ]),
        status: "active",
      },
      {
        name: "Jordan Hayes",
        email: "jordan.hayes@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: engId,
        title: "Associate DevOps Engineer",
        level: "Junior",
        managerName: "Alex Rivera (Senior Tech Lead)",
        avatarUrl: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2024-02-01",
        bio: "Passionate about Kubernetes, Terraform, and CI/CD pipelines. Aspiring to become a Cloud Infrastructure Specialist.",
        phone: "+1 (415) 902-1144",
        location: "San Francisco, CA",
        linkedinUrl: "https://linkedin.com/in/jordanhayes-devops",
        githubUrl: "https://github.com/jhayes-infra",
        portfolioUrl: "",
        workExperience: JSON.stringify([
          {
            id: "exp-jh-1",
            title: "Associate DevOps Engineer",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Feb 2024 - Present",
            current: true,
            description: "Supporting cloud infrastructure, automated build pipelines, and container deployment security.",
            achievements: [
              "Successfully automated multi-stage staging deployment using GitHub Actions",
              "Maintained Terraform state modules for 6 microservices"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-jh-1",
            degree: "B.S. in Information Systems",
            institution: "San Jose State University",
            year: "2020 - 2024",
            gradeHonors: "Cum Laude"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-jh-1",
            name: "AWS Certified Cloud Practitioner",
            issuer: "Amazon Web Services",
            issueDate: "2024",
            credentialId: "AWS-CCP-1029"
          }
        ]),
        skills: JSON.stringify([
          "Docker",
          "Kubernetes",
          "Terraform",
          "GitHub Actions",
          "Linux & Bash",
          "MariaDB & PostgreSQL"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-jh-1", language: "English", proficiency: "Native" }
        ]),
        status: "active",
      },
      {
        name: "Amara Nwosu",
        email: "amara.nwosu@company.internal",
        password: demoPasswordHash,
        role: "employee",
        departmentId: finId,
        title: "Financial Analyst",
        level: "Mid-Level",
        managerName: "Robert Hastings (VP Finance)",
        avatarUrl: "https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2023-05-12",
        bio: "Focusing on corporate FP&A, revenue forecasting, unit economics modeling, and automated KPI dashboards.",
        phone: "+1 (212) 555-8833",
        location: "New York, NY (Hybrid)",
        linkedinUrl: "https://linkedin.com/in/amaranwosu-fin",
        githubUrl: "",
        portfolioUrl: "",
        workExperience: JSON.stringify([
          {
            id: "exp-an-1",
            title: "Financial Analyst",
            company: "TalentForge Enterprise",
            location: "New York, NY",
            period: "May 2023 - Present",
            current: true,
            description: "Building automated SaaS financial models, budget variance reports, and departmental headcount analysis.",
            achievements: [
              "Automated quarterly budget vs actuals reporting for 6 departments",
              "Constructed unit economics CAC / LTV model for executive review"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-an-1",
            degree: "B.S. in Finance & Statistics",
            institution: "New York University (NYU Stern)",
            year: "2018 - 2022",
            gradeHonors: "Dean's List"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-an-1",
            name: "CFA Candidate Level II",
            issuer: "CFA Institute",
            issueDate: "2025"
          }
        ]),
        skills: JSON.stringify([
          "Financial Modeling",
          "Corporate FP&A",
          "SaaS Unit Economics",
          "Excel & Financial BI",
          "Budget Variance Analysis"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-an-1", language: "English", proficiency: "Native" },
          { id: "lang-an-2", language: "French", proficiency: "Intermediate" }
        ]),
        status: "active",
      },
      {
        name: "Sophia Thorne",
        email: "admin@company.internal",
        password: demoPasswordHash,
        role: "administrator",
        departmentId: hrId,
        title: "Enterprise System Administrator",
        level: "Director",
        managerName: "Executive Committee / Board",
        avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80",
        hireDate: "2020-01-15",
        bio: "Principal system administrator managing organizational talent architecture, reference tables, capability blueprints, access policies, and enterprise integrations.",
        phone: "+1 (415) 555-0199",
        location: "Global HQ (Executive Operations)",
        linkedinUrl: "https://linkedin.com/in/sophiathorne-admin",
        githubUrl: "https://github.com/sthorne-sysadmin",
        portfolioUrl: "https://talentforge.enterprise/admin",
        workExperience: JSON.stringify([
          {
            id: "exp-admin-1",
            title: "Enterprise System Administrator",
            company: "TalentForge Enterprise",
            location: "San Francisco, CA",
            period: "Jan 2020 - Present",
            current: true,
            description: "Supervising system configurations, HR database schemas, security roles, multi-regional compliance, and talent blueprint governance.",
            achievements: [
              "Designed RBAC system supporting 500+ employees across operational business units",
              "Instituted automated audit logging and enterprise data retention policies"
            ]
          }
        ]),
        education: JSON.stringify([
          {
            id: "edu-admin-1",
            degree: "M.S. in Information Systems & Security Management",
            institution: "Carnegie Mellon University",
            year: "2013 - 2015",
            gradeHonors: "High Distinction"
          }
        ]),
        certifications: JSON.stringify([
          {
            id: "cert-admin-1",
            name: "Certified Information Systems Security Professional (CISSP)",
            issuer: "ISC2",
            issueDate: "2021",
            credentialId: "CISSP-88210",
            credentialUrl: "https://isc2.org/verification"
          }
        ]),
        skills: JSON.stringify([
          "System Administration",
          "Enterprise RBAC & Security",
          "HR Architecture Governance",
          "MariaDB & Database Administration",
          "Audit & Compliance",
          "System Integration"
        ]),
        spokenLanguages: JSON.stringify([
          { id: "lang-adm-1", language: "English", proficiency: "Native" },
          { id: "lang-adm-2", language: "French", proficiency: "Fluent" }
        ]),
        status: "active",
      },
    ]);

  const insertedEmployees = await db.select().from(employees);

  const alex = insertedEmployees.find((e) => e.email === "alex.rivera@company.internal")!;
  const sarah = insertedEmployees.find((e) => e.email === "sarah.jenkins@company.internal")!;
  const priya = insertedEmployees.find((e) => e.email === "priya.patel@company.internal")!;
  const marcus = insertedEmployees.find((e) => e.email === "marcus.vance@company.internal")!;
  const elena = insertedEmployees.find((e) => e.email === "elena.rostova@company.internal")!;
  const david = insertedEmployees.find((e) => e.email === "david.kim@company.internal")!;
  const sofia = insertedEmployees.find((e) => e.email === "sofia.mendez@company.internal")!;
  const jordan = insertedEmployees.find((e) => e.email === "jordan.hayes@company.internal")!;
  const sophia = insertedEmployees.find((e) => e.email === "admin@company.internal")!;

  // Link managerId foreign keys
  if (sarah && alex) await db.update(employees).set({ managerId: sarah.id }).where(eq(employees.id, alex.id));
  if (alex && jordan) await db.update(employees).set({ managerId: alex.id }).where(eq(employees.id, jordan.id));
  if (marcus && priya) await db.update(employees).set({ managerId: marcus.id }).where(eq(employees.id, priya.id));
  if (elena && sophia) await db.update(employees).set({ managerId: elena.id }).where(eq(employees.id, sophia.id));

  // 5. Employee Competencies (Skills Matrix)
  const compTech = insertedCompetencies.find((c) => c.category === "Technical")!.id;
  const compComms = insertedCompetencies.find((c) => c.category === "Communication")!.id;
  const compLead = insertedCompetencies.find((c) => c.name.includes("People Leadership"))!.id;
  const compStrat = insertedCompetencies.find((c) => c.category === "Strategic")!.id;
  const compData = insertedCompetencies.find((c) => c.category === "Execution" && c.name.includes("Data"))!.id;
  const compProject = insertedCompetencies.find((c) => c.category === "Execution" && c.name.includes("Project"))!.id;
  const compConflict = insertedCompetencies.find((c) => c.name.includes("Conflict"))!.id;

  await db.insert(employeeCompetencies).values([
    // Alex Rivera
    { employeeId: alex.id, competencyId: compTech, currentScore: 4, targetScore: 5, notes: "Expert in frontend, growing cloud infrastructure breadth." },
    { employeeId: alex.id, competencyId: compLead, currentScore: 2, targetScore: 4, notes: "Targeting tech lead transition; needs coaching experience." },
    { employeeId: alex.id, competencyId: compComms, currentScore: 3, targetScore: 4, notes: "Good 1-on-1, preparing for cross-department executive briefs." },
    { employeeId: alex.id, competencyId: compStrat, currentScore: 2, targetScore: 4, notes: "Working on 12-month engineering roadmapping." },
    { employeeId: alex.id, competencyId: compProject, currentScore: 4, targetScore: 5, notes: "Strong track record delivering critical sprint commitments." },

    // Priya Patel
    { employeeId: priya.id, competencyId: compStrat, currentScore: 3, targetScore: 5, notes: "Strong on quarterly OKRs; leveling up to multi-year strategy." },
    { employeeId: priya.id, competencyId: compData, currentScore: 3, targetScore: 5, notes: "Proficient with Mixpanel, learning advanced SQL and cohort analysis." },
    { employeeId: priya.id, competencyId: compComms, currentScore: 4, targetScore: 5, notes: "Superb alignment with design and engineering teams." },
    { employeeId: priya.id, competencyId: compLead, currentScore: 2, targetScore: 4, notes: "Preparing to manage associate product managers." },

    // Elena Rostova
    { employeeId: elena.id, competencyId: compLead, currentScore: 4, targetScore: 5, notes: "Strong facilitator; designing company-wide leadership tracks." },
    { employeeId: elena.id, competencyId: compComms, currentScore: 5, targetScore: 5, notes: "Executive-level presenter and empathetic communicator." },
    { employeeId: elena.id, competencyId: compData, currentScore: 2, targetScore: 4, notes: "Upskilling in HR People Analytics and turnover metrics." },
    { employeeId: elena.id, competencyId: compConflict, currentScore: 4, targetScore: 5, notes: "Expert mediator in workplace team dynamics." },

    // David Kim
    { employeeId: david.id, competencyId: compComms, currentScore: 5, targetScore: 5, notes: "Master negotiator in closing enterprise contracts." },
    { employeeId: david.id, competencyId: compLead, currentScore: 2, targetScore: 4, notes: "Stepping into player-coach role for junior reps." },
    { employeeId: david.id, competencyId: compStrat, currentScore: 3, targetScore: 4, notes: "Aligning tier-1 pipeline with product capability timeline." },

    // Sofia Mendez
    { employeeId: sofia.id, competencyId: compProject, currentScore: 4, targetScore: 5, notes: "Flawless onboarding system coordinator." },
    { employeeId: sofia.id, competencyId: compData, currentScore: 3, targetScore: 4, notes: "Tracking Net Revenue Retention (NRR) and health scores." },
    { employeeId: sofia.id, competencyId: compLead, currentScore: 3, targetScore: 4, notes: "Guiding 3 junior CSMs through escalation protocols." },
  ]);

  // 6. Development Plans
  await db
    .insert(developmentPlans)
    .values([
      {
        employeeId: alex.id,
        title: "2026 Technical Lead & Cloud Architecture Trajectory",
        period: "H1 2026",
        targetRole: "Staff Engineer / Technical Lead",
        status: "in_progress",
        priority: "high",
        careerVision: "Transition from individual feature implementation to leading high-scale technical architecture, mentoring 4+ mid-level engineers, and representing Engineering on the Architecture Review Board.",
        strengths: "Deep TypeScript/React fluency, fast execution, strong code review standards, respected by peers.",
        areasForGrowth: "Cloud distributed systems reliability, architectural documentation, delegation and team mentorship.",
        budgetAllocated: 2500,
        budgetSpent: 850,
        mentorName: "Sarah Jenkins",
        mentorTitle: "VP of Engineering",
        completionPercentage: 62,
        startDate: "2026-01-10",
        targetCompletionDate: "2026-06-30",
        managerSignoff: true,
        managerSignedAt: signedOn("2026-01-10", 1),
        employeeSignoff: true,
        employeeSignedAt: signedOn("2026-01-10", 0),
      },
      {
        employeeId: priya.id,
        title: "Senior Product Manager Growth & Retention Mastery",
        period: "Annual 2026",
        targetRole: "Senior Product Manager (Core Funnel)",
        status: "in_progress",
        priority: "high",
        careerVision: "Become the go-to strategic product lead for the monetization engine, building data models that optimize activation rates by 25% and mentoring associate PMs.",
        strengths: "Exceptional empathy with users, clear PRDs, high velocity sprint partnership with tech leads.",
        areasForGrowth: "Deep cohort quantitative analytics, executive communication to board level, market sizing.",
        budgetAllocated: 3000,
        budgetSpent: 1995,
        mentorName: "Marcus Vance",
        mentorTitle: "Director of Product",
        completionPercentage: 48,
        startDate: "2026-01-05",
        targetCompletionDate: "2026-12-15",
        managerSignoff: true,
        managerSignedAt: signedOn("2026-01-05", 1),
        employeeSignoff: true,
        employeeSignedAt: signedOn("2026-01-05", 0),
      },
      {
        employeeId: elena.id,
        title: "People Analytics & Organizational Development Program",
        period: "H1-H2 2026",
        targetRole: "Head of Talent Development & People Ops",
        status: "in_progress",
        priority: "medium",
        careerVision: "Transform company learning culture from ad-hoc training to a measurable, competency-driven development ecosystem that boosts retention by 18%.",
        strengths: "Employee trust, workshop facilitation, DEI advocacy, high engagement scores across departments.",
        areasForGrowth: "Advanced workforce analytics, executive budget management, automated HR workflows.",
        budgetAllocated: 2000,
        budgetSpent: 950,
        mentorName: "Jonathan Bell",
        mentorTitle: "Chief People Officer",
        completionPercentage: 75,
        startDate: "2026-01-15",
        targetCompletionDate: "2026-09-30",
        managerSignoff: true,
        managerSignedAt: signedOn("2026-01-15", 1),
        employeeSignoff: true,
        employeeSignedAt: signedOn("2026-01-15", 0),
      },
      {
        employeeId: david.id,
        title: "Enterprise Sales Management & Strategic Negotiation",
        period: "Q1-Q2 2026",
        targetRole: "Regional Sales Director",
        status: "under_review",
        priority: "high",
        careerVision: "Step into front-line sales management, building quota capacity for 6 reps and spearheading Fortune 500 negotiations.",
        strengths: "Relentless pipeline generation, enterprise closing ability, customer relationship retention.",
        areasForGrowth: "Coaching junior reps, forecasting pipeline rigor, cross-functional collaboration with product marketing.",
        budgetAllocated: 2200,
        budgetSpent: 650,
        mentorName: "Victoria Sterling",
        mentorTitle: "Head of Enterprise Sales",
        completionPercentage: 80,
        startDate: "2026-01-01",
        targetCompletionDate: "2026-06-15",
        managerSignoff: true,
        managerSignedAt: signedOn("2026-01-01", 1),
        employeeSignoff: false,
      },
      {
        employeeId: sofia.id,
        title: "Customer Success Operations & Scale Strategy",
        period: "Q2-Q3 2026",
        targetRole: "Director of Customer Success Operations",
        status: "in_progress",
        priority: "medium",
        careerVision: "Develop proactive customer health score models, reduce churn below 3%, and scale onboarding playbook for high-volume accounts.",
        strengths: "Customer relationship warmth, process adherence, swift problem solving.",
        areasForGrowth: "SaaS health metrics quantification, scale tooling automation, cross-sell coordination.",
        budgetAllocated: 1800,
        budgetSpent: 490,
        mentorName: "David Lee",
        mentorTitle: "VP Customer Experience",
        completionPercentage: 35,
        startDate: "2026-02-01",
        targetCompletionDate: "2026-08-30",
        managerSignoff: true,
        managerSignedAt: signedOn("2026-02-01", 1),
        employeeSignoff: true,
        employeeSignedAt: signedOn("2026-02-01", 0),
      },
      {
        employeeId: jordan?.id ?? alex.id,
        title: "Cloud Infrastructure & SRE Certification Roadmap",
        period: "Annual 2026",
        targetRole: "Cloud Platform Engineer",
        status: "draft",
        priority: "medium",
        careerVision: "Acquire certified cloud mastery, maintain 99.99% uptime for core microservices, and automate multi-region failover tests.",
        strengths: "Quick learner, enthusiasm for containerization, meticulous documentation.",
        areasForGrowth: "Incident command during outages, Terraform modular architecture, monitoring best practices.",
        budgetAllocated: 1500,
        budgetSpent: 0,
        mentorName: "Alex Rivera",
        mentorTitle: "Senior Tech Lead",
        completionPercentage: 10,
        startDate: "2026-03-01",
        targetCompletionDate: "2026-11-30",
        managerSignoff: false,
        employeeSignoff: false,
      },
    ]);

  const insertedPlans = await db.select().from(developmentPlans);

  const alexPlan = insertedPlans[0];
  const priyaPlan = insertedPlans[1];
  const elenaPlan = insertedPlans[2];
  const davidPlan = insertedPlans[3];

  // 7. Plan Goals (70-20-10 Learning Framework)
  await db.insert(planGoals).values([
    // Alex's Goals
    {
      planId: alexPlan.id,
      title: "Lead migration to event-driven order processing architecture",
      frameworkCategory: "experiential_70",
      description: "Spearhead the technical design and phased rollout of Kafka/RabbitMQ events to replace synchronous HTTP batch jobs.",
      targetDate: "2026-04-15",
      status: "in_progress",
      priority: "high",
      successCriteria: "Zero downtime during deployment, p95 latency reduced by 30%, RFC approved by Architecture Review Board.",
      evidenceNotes: "RFC written and reviewed; completed phase 1 staging test.",
      estimatedHours: 60,
      cost: 0,
    },
    {
      planId: alexPlan.id,
      title: "Establish weekly 1-on-1 peer mentoring with Associate DevOps Engineer",
      frameworkCategory: "social_20",
      description: "Coach Jordan Hayes on CI/CD pipelines, container hardening, and code reviews twice a month.",
      targetDate: "2026-06-01",
      status: "completed",
      priority: "medium",
      successCriteria: "Jordan successfully deploys 3 standalone services with minimal escalations.",
      evidenceNotes: "Completed 8 mentoring sessions; Jordan independently resolved 2 production bugs.",
      estimatedHours: 20,
      cost: 0,
    },
    {
      planId: alexPlan.id,
      title: "AWS Certified Solutions Architect Professional Exam",
      frameworkCategory: "formal_10",
      description: "Complete formal exam prep course and pass official AWS Solutions Architect exam.",
      targetDate: "2026-03-30",
      status: "completed",
      priority: "high",
      successCriteria: "Passing score >= 750/1000 and credential verified on Credly.",
      evidenceNotes: "Passed with score of 840 on March 12, 2026.",
      estimatedHours: 40,
      cost: 850,
    },
    {
      planId: alexPlan.id,
      title: "Run engineering tech talk on Distributed State Machines",
      frameworkCategory: "social_20",
      description: "Prepare and deliver an internal engineering showcase on resilient workflow patterns to all 40 engineers.",
      targetDate: "2026-05-20",
      status: "not_started",
      priority: "low",
      successCriteria: "Audience rating > 4.5/5 and slide deck shared in company engineering knowledge base.",
      evidenceNotes: "",
      estimatedHours: 15,
      cost: 0,
    },

    // Priya's Goals
    {
      planId: priyaPlan.id,
      title: "Design and roll out new customer onboarding checklist funnel",
      frameworkCategory: "experiential_70",
      description: "Lead cross-functional squad (2 engineers, 1 designer, 1 copywriter) to rebuild the first-run customer experience.",
      targetDate: "2026-05-01",
      status: "in_progress",
      priority: "high",
      successCriteria: "Increase 14-day user activation from 28% to 38% in A/B test.",
      evidenceNotes: "A/B test live at 50% split. Initial cohort showing +7% lift.",
      estimatedHours: 80,
      cost: 0,
    },
    {
      planId: priyaPlan.id,
      title: "Reforge Product Strategy Cohort",
      frameworkCategory: "formal_10",
      description: "Participate in active 6-week cohort and complete case studies on network effects and growth loops.",
      targetDate: "2026-04-10",
      status: "completed",
      priority: "high",
      successCriteria: "Complete all 6 capstone frameworks and share findings with leadership.",
      evidenceNotes: "Received completion certificate; presented summary deck to Marcus Vance.",
      estimatedHours: 24,
      cost: 1995,
    },
    {
      planId: priyaPlan.id,
      title: "Shadow Director Marcus Vance in H2 Budget Planning Sessions",
      frameworkCategory: "social_20",
      description: "Sit in on executive resource allocation discussions and draft department trade-off memo.",
      targetDate: "2026-07-15",
      status: "not_started",
      priority: "medium",
      successCriteria: "Memo approved by Marcus with positive feedback on strategic nuance.",
      evidenceNotes: "",
      estimatedHours: 16,
      cost: 0,
    },

    // Elena's Goals
    {
      planId: elenaPlan.id,
      title: "Deploy Automated Development Plan Workflow across all 6 departments",
      frameworkCategory: "experiential_70",
      description: "Coordinate with department heads to roll out individual growth plans for 120+ team members.",
      targetDate: "2026-04-30",
      status: "completed",
      priority: "high",
      successCriteria: "Over 90% employee adoption rate by end of Q2.",
      evidenceNotes: "Reached 94% adoption across Engineering, Product, and Sales.",
      estimatedHours: 45,
      cost: 0,
    },
    {
      planId: elenaPlan.id,
      title: "SHRM Strategic Talent Management Certification",
      frameworkCategory: "formal_10",
      description: "Deepen understanding of retention forecasting, pay-band calibration, and leadership succession.",
      targetDate: "2026-03-20",
      status: "completed",
      priority: "medium",
      successCriteria: "Passing SHRM module exams.",
      evidenceNotes: "Completed on March 18, 2026.",
      estimatedHours: 20,
      cost: 950,
    },
    {
      planId: elenaPlan.id,
      title: "Launch bi-weekly 'Manager Roundtables' for first-time leads",
      frameworkCategory: "social_20",
      description: "Facilitate peer learning circle among 8 recently promoted managers on difficult conversations and delegation.",
      targetDate: "2026-06-30",
      status: "in_progress",
      priority: "high",
      successCriteria: "Average participant feedback score of 4.7/5; zero regret managerial turnover.",
      evidenceNotes: "Held 5 sessions with 100% attendance and high enthusiasm.",
      estimatedHours: 25,
      cost: 0,
    },

    // David's Goals
    {
      planId: davidPlan.id,
      title: "Co-pilot 10 Enterprise Pitches with Junior Account Executives",
      frameworkCategory: "social_20",
      description: "Act as executive sponsor on high-value calls, modeling discovery questions and objection handling.",
      targetDate: "2026-05-15",
      status: "completed",
      priority: "high",
      successCriteria: "10 joint calls completed with structured debriefs for each rep.",
      evidenceNotes: "Completed 11 joint calls, resulting in 2 closed-won deals.",
      estimatedHours: 30,
      cost: 0,
    },
    {
      planId: davidPlan.id,
      title: "VitalSmarts Crucial Conversations Course",
      frameworkCategory: "formal_10",
      description: "Complete course on de-escalating friction and navigating contract sticking points.",
      targetDate: "2026-02-28",
      status: "completed",
      priority: "medium",
      successCriteria: "Course completion and certification.",
      evidenceNotes: "Finished training on Feb 25, 2026.",
      estimatedHours: 16,
      cost: 650,
    },
    {
      planId: davidPlan.id,
      title: "Formulate Enterprise Q3 Territory & Quota Strategy Playbook",
      frameworkCategory: "experiential_70",
      description: "Build a scalable account tiering methodology to balance pipeline distribution across accounts.",
      targetDate: "2026-06-10",
      status: "in_progress",
      priority: "high",
      successCriteria: "Adopted by VP of Sales for H2 corporate quota targets.",
      evidenceNotes: "Draft version under review with VP Victoria Sterling.",
      estimatedHours: 40,
      cost: 0,
    },
  ]);

  // 8. Plan Reviews
  await db.insert(planReviews).values([
    {
      planId: alexPlan.id,
      reviewerName: "Sarah Jenkins",
      reviewerRole: "VP of Engineering",
      reviewDate: "2026-03-15",
      overallRating: "Exceeding Expectations",
      keyAchievements: "Alex passed the AWS Professional certification with distinction and has spearheaded the event-driven architecture RFC with immense clarity.",
      feedback: "Tremendous initiative. Alex demonstrated that he can communicate technical trade-offs to business partners. Next priority is giving Jordan more room to lead implementations independently.",
      employeeReflections: "I felt supported in taking time for the AWS certification. Mentoring Jordan has helped me clarify concepts I took for granted.",
      nextMilestones: "Finalize Phase 2 rollout of Kafka cluster; run Distributed State Machines tech talk.",
      status: "completed",
    },
    {
      planId: alexPlan.id,
      reviewerName: "Elena Rostova",
      reviewerRole: "HR Business Partner",
      reviewDate: "2026-01-20",
      overallRating: "On Track",
      keyAchievements: "Kickoff meeting held; goals mapped to 70-20-10 framework; training budget approved.",
      feedback: "Clear career trajectory outlined. Alex is well on his way to Staff Engineer / Tech Lead readiness.",
      employeeReflections: "Excited for this year's focus on both technical architecture and people leadership.",
      nextMilestones: "Schedule weekly 1-on-1s with Jordan and register for AWS exam.",
      status: "completed",
    },
    {
      planId: priyaPlan.id,
      reviewerName: "Marcus Vance",
      reviewerRole: "Director of Product",
      reviewDate: "2026-04-12",
      overallRating: "On Track",
      keyAchievements: "Successfully completed Reforge product cohort and immediately applied retention loops to the onboarding redesign.",
      feedback: "Priya's quantitative rigor has surged. Her PRD for the activation funnel is one of the highest quality documents we've seen this quarter.",
      employeeReflections: "Reforge was exceptionally high value. Now applying growth frameworks directly into sprint priorities.",
      nextMilestones: "Analyze the 30-day cohort retention numbers once onboarding A/B test concludes.",
      status: "completed",
    },
    {
      planId: davidPlan.id,
      reviewerName: "Victoria Sterling",
      reviewerRole: "Head of Enterprise Sales",
      reviewDate: "2026-05-18",
      overallRating: "Exceeding Expectations",
      keyAchievements: "David excelled in mentoring junior reps on high-stakes calls, directly contributing to two $120k+ ACV contract signings.",
      feedback: "David has clearly demonstrated the attributes of a future Regional Sales Director. His patience and coaching feedback have elevated the junior team.",
      employeeReflections: "Mentoring junior reps has made me a sharper closer myself. Ready to take on quota management.",
      nextMilestones: "Finalize and present the Q3 Territory Strategy to executive committee.",
      status: "completed",
    },
  ]);

  // 9. Career Blueprints / Templates
  await db.insert(careerBlueprints).values([
    {
      name: "Senior Engineer ➔ Technical Lead",
      targetRole: "Technical Lead / Staff Engineer",
      departmentName: "Engineering & Tech",
      period: "H1-H2 2026",
      careerVision: "Transition from building standalone features to driving architectural vision, championing engineering standards, and mentoring junior to mid-level engineers.",
      strengths: "Deep coding proficiency, system design fundamentals, high velocity delivery.",
      areasForGrowth: "Delegating implementation tasks, managing technical debt roadmaps, facilitating RFC cross-team reviews.",
      budgetAllocated: 2500,
      goalsJson: JSON.stringify([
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
      ]),
    },
    {
      name: "Product Manager ➔ Senior Product Manager",
      targetRole: "Senior Product Manager",
      departmentName: "Product & Design",
      period: "Annual 2026",
      careerVision: "Own full core conversion funnel, develop multi-quarter product roadmaps aligned with enterprise ARR goals, and institutionalize data experimentation.",
      strengths: "Customer discovery interviews, agile sprint execution, high UX empathy.",
      areasForGrowth: "Quantitative cohort analysis, financial unit economics modeling, executive pitch presentations.",
      budgetAllocated: 3000,
      goalsJson: JSON.stringify([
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
      ]),
    },
    {
      name: "Individual Contributor ➔ First-Time People Manager",
      targetRole: "Engineering / Team Manager",
      departmentName: "Engineering & Tech",
      period: "H1 2026",
      careerVision: "Transition successfully into frontline people management, fostering high psychological safety, conducting impactful 1:1s, and guiding career growth for 5 direct reports.",
      strengths: "Strong individual performance, dependable delivery, approachable team player.",
      areasForGrowth: "Performance feedback delivery, resolving interpersonal friction, shifting from 'doing' to 'enabling'.",
      budgetAllocated: 2200,
      goalsJson: JSON.stringify([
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
      ]),
    },
    {
      name: "HR Specialist ➔ Strategic People Partner",
      targetRole: "People Operations Business Partner",
      departmentName: "People & Talent (HR)",
      period: "Annual 2026",
      careerVision: "Become a trusted advisor to business leaders, using workforce analytics and talent frameworks to elevate retention, internal mobility, and manager effectiveness.",
      strengths: "Empathetic communication, employee relations, company culture champion.",
      areasForGrowth: "Data analytics (SQL, retention modeling), executive business case presentation, compensation structuring.",
      budgetAllocated: 2000,
      goalsJson: JSON.stringify([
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
      ]),
    },
  ]);

  // 10. Target Roles & Benchmarks
  await db.insert(targetRoles).values([
    {
      title: "Technical Lead / Staff Engineer",
      department: "Engineering & Tech",
      level: "Lead",
      coreCompetencies: "Technical Architecture & Systems Design, Cross-Functional Project Delivery, People Leadership & Coaching",
      benchmarkTargetScore: 5,
      targetAnnualBudget: 2500,
      experienceYears: "5-8 years",
      description: "Serves as lead architect and tech decision maker, steering multi-service distributed systems, writing RFCs, and mentoring senior engineers.",
    },
    {
      title: "Senior Product Manager",
      department: "Product & Design",
      level: "Senior",
      coreCompetencies: "Strategic Roadmapping & Prioritization, Data-Driven Decision Making, Stakeholder Communication & Influence",
      benchmarkTargetScore: 5,
      targetAnnualBudget: 3000,
      experienceYears: "4-7 years",
      description: "Directs high-impact product roadmaps, establishes quantitative retention loops, aligns cross-functional engineering and design squads.",
    },
    {
      title: "Director of People & Talent",
      department: "People & Talent (HR)",
      level: "Director",
      coreCompetencies: "Talent Development & Succession Planning, People Leadership & Coaching, Conflict Resolution & Negotiation",
      benchmarkTargetScore: 5,
      targetAnnualBudget: 2500,
      experienceYears: "7-10 years",
      description: "Defines corporate talent development architecture, oversees leadership tracks, and advises executive committee on workforce strategy.",
    },
    {
      title: "Regional Sales Director",
      department: "Sales & Client Growth",
      level: "Director",
      coreCompetencies: "Stakeholder Communication & Influence, People Leadership & Coaching, Strategic Roadmapping & Prioritization",
      benchmarkTargetScore: 4,
      targetAnnualBudget: 2200,
      experienceYears: "6-9 years",
      description: "Leads multi-million enterprise revenue territory, mentors team of Account Executives, and negotiates Fortune 500 contracts.",
    },
    {
      title: "Cloud Platform Engineer",
      department: "Engineering & Tech",
      level: "Senior",
      coreCompetencies: "Technical Architecture & Systems Design, Cross-Functional Project Delivery",
      benchmarkTargetScore: 4,
      targetAnnualBudget: 2000,
      experienceYears: "3-5 years",
      description: "Builds and maintains Kubernetes, multi-region cloud infrastructure, Terraform IaC, and 99.99% high availability platforms.",
    },
    {
      title: "Customer Success Operations Lead",
      department: "Customer Success",
      level: "Lead",
      coreCompetencies: "Data-Driven Decision Making, Stakeholder Communication & Influence, Cross-Functional Project Delivery",
      benchmarkTargetScore: 4,
      targetAnnualBudget: 1800,
      experienceYears: "3-6 years",
      description: "Architects customer health telemetry, onboarding playbooks, and escalations management for enterprise accounts.",
    },
  ]);

  // 11. System Settings in MariaDB
  await db.insert(systemSettings).values([
    {
      key: "default_language",
      value: "it",
      description: "Default platform language (it, en, es, fr, de)",
    },
    {
      key: "organization_name",
      value: "TalentForge Enterprise",
      description: "Corporate organization name",
    },
    {
      key: "default_plan_period",
      value: "Annual 2026",
      description: "Default planning cycle period",
    },
  ]);

  // 12. Demo talent ratings (9-box and flight risk) set by the people who know the team
  await db.insert(talentAssessments).values([
    { employeeId: alex.id, performance: 3, potential: 3, flightRisk: 2, lossImpact: 3, notes: "Delivers above expectations and is ready for more scope.", updatedBy: sarah.id },
    { employeeId: priya.id, performance: 3, potential: 2, flightRisk: 3, lossImpact: 3, notes: "Key knowledge holder; has had outside offers.", updatedBy: elena.id },
    { employeeId: david.id, performance: 2, potential: 2, flightRisk: 1, lossImpact: 2, updatedBy: elena.id },
    { employeeId: sofia.id, performance: 1, potential: 3, flightRisk: 2, lossImpact: 1, notes: "High potential, still finding the right role.", updatedBy: elena.id },
    { employeeId: jordan.id, performance: 2, potential: 1, flightRisk: 1, lossImpact: 1, updatedBy: elena.id },
    { employeeId: marcus.id, performance: 3, potential: 3, flightRisk: 1, lossImpact: 3, updatedBy: elena.id },
  ]);

  return { success: true };
}
