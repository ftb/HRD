-- =====================================================================
-- TalentForge - Opzione B: Piani di Sviluppo Risorse Umane (HRDP & IDP)
-- Database Engine: MariaDB (10.11+ LTS / 11.x)
-- Character Set: utf8mb4, Collation: utf8mb4_unicode_ci
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `talentforge_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `talentforge_db`;

SET FOREIGN_KEY_CHECKS = 0;

-- 1. Departments Table
DROP TABLE IF EXISTS `departments`;
CREATE TABLE `departments` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `code` VARCHAR(50) NOT NULL UNIQUE,
  `budget` INT NOT NULL DEFAULT 25000,
  `description` TEXT NULL,
  `icon` VARCHAR(100) NOT NULL DEFAULT 'Briefcase',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Employees Table (with complete CV in JSON)
DROP TABLE IF EXISTS `employees`;
CREATE TABLE `employees` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50) NOT NULL DEFAULT 'employee', -- 'administrator', 'hr_director', 'manager', 'employee'
  `preferred_language` VARCHAR(10) NOT NULL DEFAULT 'it', -- 'it', 'en', 'es', 'fr', 'de'
  `department_id` BIGINT UNSIGNED NULL,
  `title` VARCHAR(255) NOT NULL,
  `level` VARCHAR(50) NOT NULL DEFAULT 'Mid-Level', -- 'Junior', 'Mid-Level', 'Senior', 'Lead', 'Manager', 'Director'
  `manager_id` BIGINT UNSIGNED NULL,
  `manager_name` VARCHAR(255) NULL,
  `avatar_url` TEXT NULL,
  `hire_date` VARCHAR(50) NULL,
  `bio` TEXT NULL,
  `phone` VARCHAR(50) NULL,
  `location` VARCHAR(100) NULL,
  `linkedin_url` VARCHAR(255) NULL,
  `github_url` VARCHAR(255) NULL,
  `portfolio_url` VARCHAR(255) NULL,
  `work_experience` LONGTEXT NULL CHECK (json_valid(`work_experience`)),
  `education` LONGTEXT NULL CHECK (json_valid(`education`)),
  `certifications` LONGTEXT NULL CHECK (json_valid(`certifications`)),
  `skills` LONGTEXT NULL CHECK (json_valid(`skills`)),
  `spoken_languages` LONGTEXT NULL CHECK (json_valid(`spoken_languages`)),
  `status` VARCHAR(50) NOT NULL DEFAULT 'active',
  `remember_token` VARCHAR(100) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_employees_department` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_employees_manager` FOREIGN KEY (`manager_id`) REFERENCES `employees` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Competencies Framework Table
DROP TABLE IF EXISTS `competencies`;
CREATE TABLE `competencies` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `category` VARCHAR(100) NOT NULL, -- Technical, Leadership, Communication, Strategic, Execution
  `description` TEXT NOT NULL,
  `benchmarks` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Employee Competency Assessments Table
DROP TABLE IF EXISTS `employee_competencies`;
CREATE TABLE `employee_competencies` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `employee_id` BIGINT UNSIGNED NOT NULL,
  `competency_id` BIGINT UNSIGNED NOT NULL,
  `current_score` INT NOT NULL DEFAULT 1, -- 1 to 5
  `target_score` INT NOT NULL DEFAULT 4, -- 1 to 5
  `notes` TEXT NULL,
  `last_assessed_date` VARCHAR(50) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_emp_comp_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_emp_comp_competency` FOREIGN KEY (`competency_id`) REFERENCES `competencies` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Development Plans Table (70-20-10 Architecture)
DROP TABLE IF EXISTS `development_plans`;
CREATE TABLE `development_plans` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `employee_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `period` VARCHAR(100) NOT NULL DEFAULT 'Annual 2026',
  `target_role` VARCHAR(255) NOT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'in_progress', -- draft, in_progress, under_review, completed, needs_attention
  `priority` VARCHAR(50) NOT NULL DEFAULT 'medium', -- low, medium, high
  `career_vision` TEXT NULL,
  `strengths` TEXT NULL,
  `areas_for_growth` TEXT NULL,
  `budget_allocated` INT NOT NULL DEFAULT 2000,
  `budget_spent` INT NOT NULL DEFAULT 0,
  `mentor_name` VARCHAR(255) NULL,
  `mentor_title` VARCHAR(255) NULL,
  `completion_percentage` INT NOT NULL DEFAULT 0,
  `start_date` VARCHAR(50) NULL,
  `target_completion_date` VARCHAR(50) NULL,
  `manager_signoff` TINYINT(1) NOT NULL DEFAULT 0,
  `employee_signoff` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_dev_plans_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Plan Goals Table (70% Experiential, 20% Social, 10% Formal)
DROP TABLE IF EXISTS `plan_goals`;
CREATE TABLE `plan_goals` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `plan_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `framework_category` VARCHAR(50) NOT NULL, -- experiential_70, social_20, formal_10
  `description` TEXT NULL,
  `target_date` VARCHAR(50) NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'not_started', -- not_started, in_progress, completed
  `priority` VARCHAR(50) NOT NULL DEFAULT 'medium',
  `success_criteria` TEXT NULL,
  `evidence_notes` TEXT NULL,
  `estimated_hours` INT NOT NULL DEFAULT 10,
  `cost` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_plan_goals_plan` FOREIGN KEY (`plan_id`) REFERENCES `development_plans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Plan Reviews & Check-ins Table
DROP TABLE IF EXISTS `plan_reviews`;
CREATE TABLE `plan_reviews` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `plan_id` BIGINT UNSIGNED NOT NULL,
  `reviewer_name` VARCHAR(255) NOT NULL,
  `reviewer_role` VARCHAR(100) NOT NULL,
  `review_date` VARCHAR(50) NOT NULL,
  `overall_rating` VARCHAR(100) NOT NULL DEFAULT 'On Track',
  `key_achievements` TEXT NULL,
  `feedback` TEXT NOT NULL,
  `employee_reflections` TEXT NULL,
  `next_milestones` TEXT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'completed',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_plan_reviews_plan` FOREIGN KEY (`plan_id`) REFERENCES `development_plans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Training Courses Catalog Table
DROP TABLE IF EXISTS `training_courses`;
CREATE TABLE `training_courses` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(255) NOT NULL,
  `provider` VARCHAR(255) NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `framework_category` VARCHAR(50) NOT NULL DEFAULT 'formal_10',
  `duration_hours` INT NOT NULL DEFAULT 12,
  `cost` INT NOT NULL DEFAULT 450,
  `level` VARCHAR(50) NOT NULL DEFAULT 'Intermediate',
  `description` TEXT NOT NULL,
  `skills_covered` TEXT NULL,
  `certification_offered` TINYINT(1) NOT NULL DEFAULT 1,
  `url` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Career Blueprints Table (Templates)
DROP TABLE IF EXISTS `career_blueprints`;
CREATE TABLE `career_blueprints` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `target_role` VARCHAR(255) NOT NULL,
  `department_name` VARCHAR(255) NOT NULL,
  `period` VARCHAR(100) NOT NULL DEFAULT 'Annual 2026',
  `career_vision` TEXT NULL,
  `strengths` TEXT NULL,
  `areas_for_growth` TEXT NULL,
  `budget_allocated` INT NOT NULL DEFAULT 2500,
  `goals_json` LONGTEXT NOT NULL CHECK (json_valid(`goals_json`)),
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Target Roles Table (Benchmarks)
DROP TABLE IF EXISTS `target_roles`;
CREATE TABLE `target_roles` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(255) NOT NULL,
  `department` VARCHAR(255) NOT NULL,
  `level` VARCHAR(50) NOT NULL DEFAULT 'Senior',
  `core_competencies` TEXT NULL,
  `benchmark_target_score` INT NOT NULL DEFAULT 4,
  `target_annual_budget` INT NOT NULL DEFAULT 2500,
  `experience_years` VARCHAR(100) NOT NULL DEFAULT '3-5 years',
  `description` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. System Settings Table
DROP TABLE IF EXISTS `system_settings`;
CREATE TABLE `system_settings` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `key` VARCHAR(100) NOT NULL UNIQUE,
  `value` TEXT NOT NULL,
  `description` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- SEED DATA (EXACT PARITY WITH DATABASE SEEDER)
-- =====================================================================

-- 1. Departments (6)
INSERT INTO `departments` (`id`, `name`, `code`, `budget`, `description`, `icon`) VALUES
(1, 'Engineering & Tech', 'ENG', 45000, 'Software engineering, infrastructure, architecture, and developer operations.', 'Cpu'),
(2, 'Product & Design', 'PROD', 32000, 'Product strategy, user research, UX/UI design, and design systems.', 'Layers'),
(3, 'People & Talent (HR)', 'HR', 28000, 'Human resources, talent acquisition, organizational development, and employee experience.', 'Users'),
(4, 'Sales & Client Growth', 'SALES', 38000, 'Enterprise sales, client partnership, revenue operations, and account management.', 'TrendingUp'),
(5, 'Customer Success', 'CS', 20000, 'Customer onboarding, client satisfaction, retention, and enablement.', 'HeartHandshake'),
(6, 'Finance & Operations', 'FIN', 22000, 'Financial planning, accounting, legal compliance, and business operations.', 'DollarSign');

-- 2. Employees (10)
INSERT INTO `employees` (`id`, `name`, `email`, `password`, `role`, `preferred_language`, `department_id`, `title`, `level`, `manager_id`, `manager_name`, `avatar_url`, `phone`, `location`, `linkedin_url`, `github_url`, `portfolio_url`, `bio`, `work_experience`, `education`, `certifications`, `skills`, `spoken_languages`, `status`) VALUES
(1, 'Alex Rivera', 'alex.rivera@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 1, 'Senior Fullstack Engineer', 'Senior', 2, 'Sarah Jenkins (VP Engineering)', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 890-2341', 'San Francisco, CA (Hybrid)', 'https://linkedin.com/in/alexrivera-tech', 'https://github.com/alexrivera-dev', 'https://alexrivera.dev', 'Specializing in Next.js, Node.js microservices, and distributed cloud systems. Stepping into Technical Lead and Architecture governance.',
'[{"id":"exp-1","title":"Senior Fullstack Engineer","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Mar 2023 - Present","current":true,"description":"Architecting Next.js enterprise applications, Node.js event-driven microservices, and high-performance MariaDB databases.","achievements":["Reduced p95 page latency by 38%","Designed decoupled Kafka event bus","Mentored 4 software engineers"]},{"id":"exp-2","title":"Software Engineer II","company":"CloudScale Platforms Inc.","location":"San Jose, CA","period":"Aug 2020 - Feb 2023","current":false,"description":"Built core multi-tenant dashboard and automated Kubernetes deployment pipeline.","achievements":["Developed high-throughput data sync service handling 15M records daily"]}]',
'[{"id":"edu-1","degree":"B.S. in Computer Science & Engineering","institution":"University of California, Berkeley","year":"2014 - 2018","gradeHonors":"Magna Cum Laude, GPA 3.86"}]',
'[{"id":"cert-1","name":"AWS Certified Solutions Architect Professional","issuer":"Amazon Web Services (AWS)","issueDate":"Mar 2026","credentialId":"AWS-PSA-908124","credentialUrl":"https://aws.amazon.com/verification"},{"id":"cert-2","name":"Certified Kubernetes Administrator (CKA)","issuer":"Linux Foundation & CNCF","issueDate":"Nov 2024","credentialId":"CKA-782103","credentialUrl":"https://cncf.io/certification"}]',
'["TypeScript","PHP & Laravel","Node.js","MariaDB","Docker & Kubernetes","AWS Cloud Architecture","System Design","CI/CD & DevOps"]',
'[{"id":"lang-1","language":"English","proficiency":"Native"},{"id":"lang-2","language":"Italian","proficiency":"Fluent"}]',
'active'),

(2, 'Sarah Jenkins', 'sarah.jenkins@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'manager', 'it', 1, 'VP of Engineering', 'Director', NULL, 'Jonathan Bell (Chief Executive)', 'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 772-9104', 'San Francisco, CA (Headquarters)', 'https://linkedin.com/in/sarahjenkins-vp', 'https://github.com/sjenkins-tech', 'https://sarahjenkins.io', 'Leading 35+ engineers across core platforms, mentoring engineering leads and driving technical excellence.',
'[{"id":"exp-sj-1","title":"VP of Engineering","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"May 2021 - Present","current":true,"description":"Directing 5 engineering squads. Overseeing engineering budget, hiring, and promotion cycles.","achievements":["Scaled engineering organization from 12 to 38 engineers","Maintained 99.99% SLA platform"]}]',
'[{"id":"edu-sj-1","degree":"M.S. in Computer Science","institution":"Stanford University","year":"2013 - 2015","gradeHonors":"Distinction in Systems Research"}]',
'[{"id":"cert-sj-1","name":"Executive Leadership Certification","issuer":"Harvard Business School","issueDate":"2023","credentialId":"HBS-EL-491"}]',
'["Engineering Leadership","MariaDB Administration","Cloud Infrastructure","Budget & Resource Allocation","Agile Transformation"]',
'[{"id":"lang-sj-1","language":"English","proficiency":"Native"},{"id":"lang-sj-2","language":"German","proficiency":"Professional"}]',
'active'),

(3, 'Priya Patel', 'priya.patel@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 2, 'Product Manager', 'Mid-Level', 4, 'Marcus Vance (Director of Product)', 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 612-4491', 'San Francisco, CA (Hybrid)', 'https://linkedin.com/in/priyapatel-pm', 'https://github.com/priyapatel-prod', 'https://priyapatel.pm', 'Leading core platform user experience and checkout funnel optimization. Focusing on data-driven prioritization and growth loops.',
'[{"id":"exp-pp-1","title":"Product Manager","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Sep 2022 - Present","current":true,"description":"Leading core conversion funnel, user onboarding redesign, and product analytics instrumentation.","achievements":["Increased 14-day user activation rate by 18%","Authored comprehensive PRDs for enterprise permissions"]}]',
'[{"id":"edu-pp-1","degree":"B.A. in Economics & Cognitive Science","institution":"University of California, Davis","year":"2016 - 2020","gradeHonors":"Honors Graduate"}]',
'[{"id":"cert-pp-1","name":"Reforge Product Strategy Certificate","issuer":"Reforge","issueDate":"2024","credentialId":"REF-PS-710"}]',
'["Product Strategy","PRD Authoring","User Analytics","SQL & Cohort Analysis","A/B Testing","Agile / Scrum"]',
'[{"id":"lang-pp-1","language":"English","proficiency":"Native"},{"id":"lang-pp-2","language":"Hindi","proficiency":"Fluent"}]',
'active'),

(4, 'Marcus Vance', 'marcus.vance@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'manager', 'it', 2, 'Director of Product', 'Director', NULL, 'Claire Zhang (Chief Product Officer)', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 789-3321', 'San Francisco, CA (Headquarters)', 'https://linkedin.com/in/marcusvance-director', 'https://github.com/mvance-prod', 'https://marcusvance.com', 'Oversees 4 product teams. Mentoring mid-level PMs and driving the 2026 enterprise roadmap.',
'[{"id":"exp-mv-1","title":"Director of Product","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Jan 2021 - Present","current":true,"description":"Directing product managers across core suite, aligning roadmap with enterprise ARR targets.","achievements":["Formulated 2026 enterprise product strategy","Coached 4 PMs to promotion readiness"]}]',
'[{"id":"edu-mv-1","degree":"M.B.A. in Technology & Strategy","institution":"Carnegie Mellon University","year":"2014 - 2016","gradeHonors":"Dean Commendation"}]',
'[{"id":"cert-mv-1","name":"Certified Scrum Product Owner (CSPO)","issuer":"Scrum Alliance","issueDate":"2022","credentialId":"CSPO-3910"}]',
'["Product Management","Executive Roadmapping","Market Sizing","Team Coaching","P&L Governance"]',
'[{"id":"lang-mv-1","language":"English","proficiency":"Native"}]',
'active'),

(5, 'Elena Rostova', 'elena.rostova@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'hr_director', 'it', 3, 'Director of People & Talent', 'Director', NULL, 'Jonathan Bell (Chief People Officer)', 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 555-0144', 'San Francisco, CA (Headquarters)', 'https://linkedin.com/in/elenarostova-hr', NULL, 'https://talentforge.enterprise/people', 'Spearheading talent development programs, onboarding excellence, and internal leadership coaching initiatives across the organization.',
'[{"id":"exp-er-1","title":"Director of People & Talent","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Apr 2022 - Present","current":true,"description":"Leading organization capability architecture, 70-20-10 learning frameworks, and succession planning.","achievements":["Designed enterprise Individual Development Plan program reaching 94% adoption","Boosted employee retention by 16%"]}]',
'[{"id":"edu-er-1","degree":"M.S. in Industrial & Labor Relations","institution":"Cornell University","year":"2015 - 2017","gradeHonors":"Summa Cum Laude"}]',
'[{"id":"cert-er-1","name":"SHRM Senior Certified Professional (SHRM-SCP)","issuer":"SHRM","issueDate":"2023","credentialId":"SHRM-SCP-9812"}]',
'["Talent Management","People Analytics","Succession Planning","70-20-10 Learning Framework","Executive Coaching"]',
'[{"id":"lang-er-1","language":"English","proficiency":"Fluent"},{"id":"lang-er-2","language":"Italian","proficiency":"Native"}]',
'active'),

(6, 'David Kim', 'david.kim@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 4, 'Senior Enterprise Account Executive', 'Senior', NULL, 'Victoria Sterling (Head of Enterprise Sales)', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&h=256&q=80', '+1 (312) 890-4411', 'Chicago, IL (Remote)', 'https://linkedin.com/in/davidkim-sales', NULL, NULL, 'Top producer in Midwest & Western enterprise accounts. Developing skills in team coaching and strategic sales leadership.',
'[{"id":"exp-dk-1","title":"Senior Enterprise Account Executive","company":"TalentForge Enterprise","location":"Chicago, IL","period":"Jul 2023 - Present","current":true,"description":"Selling multi-year enterprise talent management subscriptions to Fortune 500 accounts.","achievements":["Achieved 142% of annual quota in FY2024","Closed two $120k+ ACV contracts"]}]',
'[{"id":"edu-dk-1","degree":"B.S. in Business Administration","institution":"Northwestern University","year":"2015 - 2019"}]',
'[{"id":"cert-dk-1","name":"Crucial Conversations for Negotiation","issuer":"VitalSmarts","issueDate":"2026"}]',
'["Enterprise Sales","Contract Negotiation","Pipeline Forecasting","Team Mentorship"]',
'[{"id":"lang-dk-1","language":"English","proficiency":"Native"},{"id":"lang-dk-2","language":"Korean","proficiency":"Fluent"}]',
'active'),

(7, 'Sofia Mendez', 'sofia.mendez@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 5, 'Customer Success Lead', 'Lead', NULL, 'David Lee (VP Customer Experience)', 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 304-9912', 'San Francisco, CA (Hybrid)', 'https://linkedin.com/in/sofiamendez-cs', NULL, NULL, 'Championing client retention, executive sponsor cadence, and cross-functional bug resolution workflows.',
'[{"id":"exp-sm-1","title":"Customer Success Lead","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Nov 2022 - Present","current":true,"description":"Managing top 25 high-ARR enterprise accounts and establishing customer onboarding playbooks.","achievements":["Maintained 98.5% gross logo retention rate","Standardized executive QBR cadence"]}]',
'[{"id":"edu-sm-1","degree":"B.A. in Communications","institution":"University of California, Los Angeles (UCLA)","year":"2017 - 2021"}]',
'[{"id":"cert-sm-1","name":"Customer Success Excellence","issuer":"Gainsight","issueDate":"2023"}]',
'["Customer Retention","Health Score Modeling","Executive QBRs","Escalation Management"]',
'[{"id":"lang-sm-1","language":"English","proficiency":"Native"},{"id":"lang-sm-2","language":"Spanish","proficiency":"Native"}]',
'active'),

(8, 'Jordan Hayes', 'jordan.hayes@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 1, 'Associate DevOps Engineer', 'Junior', 1, 'Alex Rivera (Senior Tech Lead)', 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 902-1144', 'San Francisco, CA', 'https://linkedin.com/in/jordanhayes-devops', 'https://github.com/jhayes-infra', NULL, 'Passionate about Kubernetes, Terraform, and CI/CD pipelines. Aspiring to become a Cloud Infrastructure Specialist.',
'[{"id":"exp-jh-1","title":"Associate DevOps Engineer","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Feb 2024 - Present","current":true,"description":"Supporting cloud infrastructure, automated build pipelines, and container deployment security.","achievements":["Automated multi-stage staging deployment using GitHub Actions"]}]',
'[{"id":"edu-jh-1","degree":"B.S. in Information Systems","institution":"San Jose State University","year":"2020 - 2024","gradeHonors":"Cum Laude"}]',
'[{"id":"cert-jh-1","name":"AWS Certified Cloud Practitioner","issuer":"AWS","issueDate":"2024"}]',
'["Docker","Kubernetes","Terraform","GitHub Actions","Linux & Bash","MariaDB & PostgreSQL"]',
'[{"id":"lang-jh-1","language":"English","proficiency":"Native"}]',
'active'),

(9, 'Amara Nwosu', 'amara.nwosu@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'employee', 'it', 6, 'Financial Analyst', 'Mid-Level', NULL, 'Robert Hastings (VP Finance)', 'https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?auto=format&fit=crop&w=256&h=256&q=80', '+1 (212) 555-8833', 'New York, NY (Hybrid)', 'https://linkedin.com/in/amaranwosu-fin', NULL, NULL, 'Focusing on corporate FP&A, revenue forecasting, unit economics modeling, and automated KPI dashboards.',
'[{"id":"exp-an-1","title":"Financial Analyst","company":"TalentForge Enterprise","location":"New York, NY","period":"May 2023 - Present","current":true,"description":"Building automated SaaS financial models, budget variance reports, and departmental headcount analysis.","achievements":["Automated quarterly budget vs actuals reporting for 6 departments"]}]',
'[{"id":"edu-an-1","degree":"B.S. in Finance & Statistics","institution":"New York University (NYU Stern)","year":"2018 - 2022","gradeHonors":"Dean List"}]',
'[{"id":"cert-an-1","name":"CFA Candidate Level II","issuer":"CFA Institute","issueDate":"2025"}]',
'["Financial Modeling","Corporate FP&A","SaaS Unit Economics","Excel & Financial BI"]',
'[{"id":"lang-an-1","language":"English","proficiency":"Native"},{"id":"lang-an-2","language":"French","proficiency":"Intermediate"}]',
'active'),

(10, 'Sophia Thorne', 'admin@company.internal', '$2y$12$e6J7QG1H5Dk/5j8Z1F1KweO6G2J6L8H0K1M3N5P7R9T1V3X5Z7B9C', 'administrator', 'it', 3, 'Enterprise System Administrator', 'Director', 5, 'Executive Committee / Board', 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80', '+1 (415) 555-0199', 'Global HQ (Executive Operations)', 'https://linkedin.com/in/sophiathorne-admin', 'https://github.com/sthorne-sysadmin', 'https://talentforge.enterprise/admin', 'Principal system administrator managing organizational talent architecture, reference tables, capability blueprints, access policies, and enterprise integrations.',
'[{"id":"exp-admin-1","title":"Enterprise System Administrator","company":"TalentForge Enterprise","location":"San Francisco, CA","period":"Jan 2020 - Present","current":true,"description":"Supervising system configurations, MariaDB database schemas, security roles, multi-regional compliance, and talent blueprint governance.","achievements":["Designed RBAC system supporting 500+ employees","Instituted automated audit logging and enterprise data retention policies"]}]',
'[{"id":"edu-admin-1","degree":"M.S. in Information Systems & Security Management","institution":"Carnegie Mellon University","year":"2013 - 2015","gradeHonors":"High Distinction"}]',
'[{"id":"cert-admin-1","name":"Certified Information Systems Security Professional (CISSP)","issuer":"ISC2","issueDate":"2021","credentialId":"CISSP-88210"}]',
'["System Administration","Enterprise RBAC & Security","HR Architecture Governance","MariaDB & Database Administration","Audit & Compliance"]',
'[{"id":"lang-adm-1","language":"English","proficiency":"Native"},{"id":"lang-adm-2","language":"French","proficiency":"Fluent"}]',
'active');

-- 3. Competencies (8)
INSERT INTO `competencies` (`id`, `name`, `category`, `description`, `benchmarks`) VALUES
(1, 'Technical Architecture & Systems Design', 'Technical', 'Ability to design scalable, resilient, maintainable distributed systems and make sound tech trade-offs.', '1: Understands components; 3: Designs modular services; 5: Enterprise-wide architectural authority'),
(2, 'Stakeholder Communication & Influence', 'Communication', 'Articulating complex ideas with clarity to cross-functional teams, executives, and clients.', '1: Communicates with peers; 3: Leads department presentations; 5: Influences C-suite and company board'),
(3, 'People Leadership & Coaching', 'Leadership', 'Mentoring colleagues, conducting high-impact 1-on-1s, giving constructive feedback, and developing talent.', '1: Self-directed; 3: Active mentor; 5: Builds high-performing leaders across divisions'),
(4, 'Strategic Roadmapping & Prioritization', 'Strategic', 'Balancing short-term delivery with long-term strategic company bets and OKRs.', '1: Executes assigned tasks; 3: Owns quarterly team roadmaps; 5: Shapes multi-year business vision'),
(5, 'Data-Driven Decision Making', 'Execution', 'Synthesizing analytics, user metrics, and business data to drive validated initiatives.', '1: Uses dashboards; 3: Conducts deep cohort analyses; 5: Institutionalizes predictive data culture'),
(6, 'Cross-Functional Project Delivery', 'Execution', 'Driving complex projects across engineering, design, marketing, and legal on time and within scope.', '1: Delivers individual tasks; 3: Coordinates sprint teams; 5: Leads enterprise transformation programs'),
(7, 'Conflict Resolution & Negotiation', 'Leadership', 'Navigating disagreements with empathy, aligning misaligned priorities, and de-escalating friction.', '1: Avoids disputes; 3: Resolves peer disputes; 5: Resolves high-stakes commercial & inter-departmental conflicts'),
(8, 'Talent Development & Succession Planning', 'Leadership', 'Identifying future leaders, formulating personalized growth trajectories, and mitigating organizational risk.', '1: Focuses on own path; 3: Mentors direct reports; 5: Architects enterprise talent pipeline');

-- 4. Employee Competency Assessments (19)
INSERT INTO `employee_competencies` (`employee_id`, `competency_id`, `current_score`, `target_score`, `notes`, `last_assessed_date`) VALUES
(1, 1, 4, 5, 'Expert in frontend, growing cloud infrastructure breadth.', '2026-03-01'),
(1, 3, 2, 4, 'Targeting tech lead transition; needs coaching experience.', '2026-03-01'),
(1, 2, 3, 4, 'Good 1-on-1, preparing for cross-department executive briefs.', '2026-03-01'),
(1, 4, 2, 4, 'Working on 12-month engineering roadmapping.', '2026-03-01'),
(1, 6, 4, 5, 'Strong track record delivering critical sprint commitments.', '2026-03-01'),
(3, 4, 3, 5, 'Strong on quarterly OKRs; leveling up to multi-year strategy.', '2026-03-01'),
(3, 5, 3, 5, 'Proficient with Mixpanel, learning advanced SQL and cohort analysis.', '2026-03-01'),
(3, 2, 4, 5, 'Superb alignment with design and engineering teams.', '2026-03-01'),
(3, 3, 2, 4, 'Preparing to manage associate product managers.', '2026-03-01'),
(5, 3, 4, 5, 'Strong facilitator; designing company-wide leadership tracks.', '2026-03-01'),
(5, 2, 5, 5, 'Executive-level presenter and empathetic communicator.', '2026-03-01'),
(5, 5, 2, 4, 'Upskilling in HR People Analytics and turnover metrics.', '2026-03-01'),
(5, 7, 4, 5, 'Expert mediator in workplace team dynamics.', '2026-03-01'),
(6, 2, 5, 5, 'Master negotiator in closing enterprise contracts.', '2026-03-01'),
(6, 3, 2, 4, 'Stepping into player-coach role for junior reps.', '2026-03-01'),
(6, 4, 3, 4, 'Aligning tier-1 pipeline with product capability timeline.', '2026-03-01'),
(7, 6, 4, 5, 'Flawless onboarding system coordinator.', '2026-03-01'),
(7, 5, 3, 4, 'Tracking Net Revenue Retention (NRR) and health scores.', '2026-03-01'),
(7, 3, 3, 4, 'Guiding 3 junior CSMs through escalation protocols.', '2026-03-01');

-- 5. Development Plans (6)
INSERT INTO `development_plans` (`id`, `employee_id`, `title`, `period`, `target_role`, `status`, `priority`, `career_vision`, `strengths`, `areas_for_growth`, `budget_allocated`, `budget_spent`, `mentor_name`, `mentor_title`, `completion_percentage`, `start_date`, `target_completion_date`, `manager_signoff`, `employee_signoff`) VALUES
(1, 1, '2026 Technical Lead & Cloud Architecture Trajectory', 'H1 2026', 'Staff Engineer / Technical Lead', 'in_progress', 'high', 'Transition from individual feature implementation to leading high-scale technical architecture, mentoring 4+ mid-level engineers, and representing Engineering on the Architecture Review Board.', 'Deep TypeScript/React fluency, fast execution, strong code review standards, respected by peers.', 'Cloud distributed systems reliability, architectural documentation, delegation and team mentorship.', 2500, 850, 'Sarah Jenkins', 'VP of Engineering', 62, '2026-01-10', '2026-06-30', 1, 1),
(2, 3, 'Senior Product Manager Growth & Retention Mastery', 'Annual 2026', 'Senior Product Manager (Core Funnel)', 'in_progress', 'high', 'Become the go-to strategic product lead for the monetization engine, building data models that optimize activation rates by 25% and mentoring associate PMs.', 'Exceptional empathy with users, clear PRDs, high velocity sprint partnership with tech leads.', 'Deep cohort quantitative analytics, executive communication to board level, market sizing.', 3000, 1995, 'Marcus Vance', 'Director of Product', 48, '2026-01-05', '2026-12-15', 1, 1),
(3, 5, 'People Analytics & Organizational Development Program', 'H1-H2 2026', 'Head of Talent Development & People Ops', 'in_progress', 'medium', 'Transform company learning culture from ad-hoc training to a measurable, competency-driven development ecosystem that boosts retention by 18%.', 'Employee trust, workshop facilitation, DEI advocacy, high engagement scores across departments.', 'Advanced workforce analytics, executive budget management, automated HR workflows.', 2000, 950, 'Jonathan Bell', 'Chief People Officer', 75, '2026-01-15', '2026-09-30', 1, 1),
(4, 6, 'Enterprise Sales Management & Strategic Negotiation', 'Q1-Q2 2026', 'Regional Sales Director', 'under_review', 'high', 'Step into front-line sales management, building quota capacity for 6 reps and spearheading Fortune 500 negotiations.', 'Relentless pipeline generation, enterprise closing ability, customer relationship retention.', 'Coaching junior reps, forecasting pipeline rigor, cross-functional collaboration with product marketing.', 2200, 650, 'Victoria Sterling', 'Head of Enterprise Sales', 80, '2026-01-01', '2026-06-15', 1, 0),
(5, 7, 'Customer Success Operations & Scale Strategy', 'Q2-Q3 2026', 'Director of Customer Success Operations', 'in_progress', 'medium', 'Develop proactive customer health score models, reduce churn below 3%, and scale onboarding playbook for high-volume accounts.', 'Customer relationship warmth, process adherence, swift problem solving.', 'SaaS health metrics quantification, scale tooling automation, cross-sell coordination.', 1800, 490, 'David Lee', 'VP Customer Experience', 35, '2026-02-01', '2026-08-30', 1, 1),
(6, 8, 'Cloud Infrastructure & SRE Certification Roadmap', 'Annual 2026', 'Cloud Platform Engineer', 'draft', 'medium', 'Acquire certified cloud mastery, maintain 99.99% uptime for core microservices, and automate multi-region failover tests.', 'Quick learner, enthusiasm for containerization, meticulous documentation.', 'Incident command during outages, Terraform modular architecture, monitoring best practices.', 1500, 0, 'Alex Rivera', 'Senior Tech Lead', 10, '2026-03-01', '2026-11-30', 0, 0);

-- 6. Plan Goals (13)
INSERT INTO `plan_goals` (`id`, `plan_id`, `title`, `framework_category`, `description`, `target_date`, `status`, `priority`, `success_criteria`, `evidence_notes`, `estimated_hours`, `cost`) VALUES
(1, 1, 'Lead migration to event-driven order processing architecture', 'experiential_70', 'Spearhead the technical design and phased rollout of Kafka/RabbitMQ events to replace synchronous HTTP batch jobs.', '2026-04-15', 'in_progress', 'high', 'Zero downtime during deployment, p95 latency reduced by 30%, RFC approved by Architecture Review Board.', 'RFC written and reviewed; completed phase 1 staging test.', 60, 0),
(2, 1, 'Establish weekly 1-on-1 peer mentoring with Associate DevOps Engineer', 'social_20', 'Coach Jordan Hayes on CI/CD pipelines, container hardening, and code reviews twice a month.', '2026-06-01', 'completed', 'medium', 'Jordan successfully deploys 3 standalone services with minimal escalations.', 'Completed 8 mentoring sessions; Jordan independently resolved 2 production bugs.', 20, 0),
(3, 1, 'AWS Certified Solutions Architect Professional Exam', 'formal_10', 'Complete formal exam prep course and pass official AWS Solutions Architect exam.', '2026-03-30', 'completed', 'high', 'Passing score >= 750/1000 and credential verified on Credly.', 'Passed with score of 840 on March 12, 2026.', 40, 850),
(4, 1, 'Run engineering tech talk on Distributed State Machines', 'social_20', 'Prepare and deliver an internal engineering showcase on resilient workflow patterns to all 40 engineers.', '2026-05-20', 'not_started', 'low', 'Audience rating > 4.5/5 and slide deck shared in company engineering knowledge base.', '', 15, 0),
(5, 2, 'Design and roll out new customer onboarding checklist funnel', 'experiential_70', 'Lead cross-functional squad (2 engineers, 1 designer, 1 copywriter) to rebuild the first-run customer experience.', '2026-05-01', 'in_progress', 'high', 'Increase 14-day user activation from 28% to 38% in A/B test.', 'A/B test live at 50% split. Initial cohort showing +7% lift.', 80, 0),
(6, 2, 'Reforge Product Strategy Cohort', 'formal_10', 'Participate in active 6-week cohort and complete case studies on network effects and growth loops.', '2026-04-10', 'completed', 'high', 'Complete all 6 capstone frameworks and share findings with leadership.', 'Received completion certificate; presented summary deck to Marcus Vance.', 24, 1995),
(7, 2, 'Shadow Director Marcus Vance in H2 Budget Planning Sessions', 'social_20', 'Sit in on executive resource allocation discussions and draft department trade-off memo.', '2026-07-15', 'not_started', 'medium', 'Memo approved by Marcus with positive feedback on strategic nuance.', '', 16, 0),
(8, 3, 'Deploy Automated Development Plan Workflow across all 6 departments', 'experiential_70', 'Coordinate with department heads to roll out individual growth plans for 120+ team members.', '2026-04-30', 'completed', 'high', 'Over 90% employee adoption rate by end of Q2.', 'Reached 94% adoption across Engineering, Product, and Sales.', 45, 0),
(9, 3, 'SHRM Strategic Talent Management Certification', 'formal_10', 'Deepen understanding of retention forecasting, pay-band calibration, and leadership succession.', '2026-03-20', 'completed', 'medium', 'Passing SHRM module exams.', 'Completed on March 18, 2026.', 20, 950),
(10, 3, 'Launch bi-weekly Manager Roundtables for first-time leads', 'social_20', 'Facilitate peer learning circle among 8 recently promoted managers on difficult conversations and delegation.', '2026-06-30', 'in_progress', 'high', 'Average participant feedback score of 4.7/5; zero regret managerial turnover.', 'Held 5 sessions with 100% attendance and high enthusiasm.', 25, 0),
(11, 4, 'Co-pilot 10 Enterprise Pitches with Junior Account Executives', 'social_20', 'Act as executive sponsor on high-value calls, modeling discovery questions and objection handling.', '2026-05-15', 'completed', 'high', '10 joint calls completed with structured debriefs for each rep.', 'Completed 11 joint calls, resulting in 2 closed-won deals.', 30, 0),
(12, 4, 'VitalSmarts Crucial Conversations Course', 'formal_10', 'Complete course on de-escalating friction and navigating contract sticking points.', '2026-02-28', 'completed', 'medium', 'Course completion and certification.', 'Finished training on Feb 25, 2026.', 16, 650),
(13, 4, 'Formulate Enterprise Q3 Territory & Quota Strategy Playbook', 'experiential_70', 'Build a scalable account tiering methodology to balance pipeline distribution across accounts.', '2026-06-10', 'in_progress', 'high', 'Adopted by VP of Sales for H2 corporate quota targets.', 'Draft version under review with VP Victoria Sterling.', 40, 0);

-- 7. Plan Reviews (4)
INSERT INTO `plan_reviews` (`id`, `plan_id`, `reviewer_name`, `reviewer_role`, `review_date`, `overall_rating`, `key_achievements`, `feedback`, `employee_reflections`, `next_milestones`, `status`) VALUES
(1, 1, 'Sarah Jenkins', 'VP of Engineering', '2026-03-15', 'Exceeding Expectations', 'Alex passed the AWS Professional certification with distinction and has spearheaded the event-driven architecture RFC with immense clarity.', 'Tremendous initiative. Alex demonstrated that he can communicate technical trade-offs to business partners. Next priority is giving Jordan more room to lead implementations independently.', 'I felt supported in taking time for the AWS certification. Mentoring Jordan has helped me clarify concepts I took for granted.', 'Finalize Phase 2 rollout of Kafka cluster; run Distributed State Machines tech talk.', 'completed'),
(2, 1, 'Elena Rostova', 'HR Business Partner', '2026-01-20', 'On Track', 'Kickoff meeting held; goals mapped to 70-20-10 framework; training budget approved.', 'Clear career trajectory outlined. Alex is well on his way to Staff Engineer / Tech Lead readiness.', 'Excited for this year focus on both technical architecture and people leadership.', 'Schedule weekly 1-on-1s with Jordan and register for AWS exam.', 'completed'),
(3, 2, 'Marcus Vance', 'Director of Product', '2026-04-12', 'On Track', 'Successfully completed Reforge product cohort and immediately applied retention loops to the onboarding redesign.', 'Priya quantitative rigor has surged. Her PRD for the activation funnel is one of the highest quality documents we have seen this quarter.', 'Reforge was exceptionally high value. Now applying growth frameworks directly into sprint priorities.', 'Analyze the 30-day cohort retention numbers once onboarding A/B test concludes.', 'completed'),
(4, 4, 'Victoria Sterling', 'Head of Enterprise Sales', '2026-05-18', 'Exceeding Expectations', 'David excelled in mentoring junior reps on high-stakes calls, directly contributing to two $120k+ ACV contract signings.', 'David has clearly demonstrated the attributes of a future Regional Sales Director. His patience and coaching feedback have elevated the junior team.', 'Mentoring junior reps has made me a sharper closer myself. Ready to take on quota management.', 'Finalize and present the Q3 Territory Strategy to executive committee.', 'completed');

-- 8. Training Courses (6)
INSERT INTO `training_courses` (`id`, `title`, `provider`, `category`, `framework_category`, `duration_hours`, `cost`, `level`, `description`, `skills_covered`, `certification_offered`, `url`) VALUES
(1, 'Executive Leadership & People Management Intensive', 'Harvard Division of Continuing Education', 'Leadership', 'formal_10', 32, 1650, 'Advanced', 'High-impact workshop covering emotional intelligence, coaching frameworks, delegating with authority, and high-stakes feedback.', 'People Leadership, Coaching, Conflict Management, Executive Presence', 1, 'https://harvard.edu/programs/executive-leadership'),
(2, 'AWS Certified Solutions Architect Professional', 'Amazon Web Services (AWS)', 'Tech & Engineering', 'formal_10', 40, 850, 'Advanced', 'Master modern cloud architecture, cost optimization, disaster recovery, security policies, and high-availability systems.', 'Cloud Architecture, Distributed Systems, High Availability, Security', 1, 'https://aws.amazon.com/certification/solutions-architect-professional'),
(3, 'Reforge Product Strategy & Growth Cohort', 'Reforge', 'Product & Strategy', 'formal_10', 24, 1995, 'Advanced', 'Battle-tested product strategy frameworks from Silicon Valley top executives for scaling products and building competitive moats.', 'Strategic Roadmapping, Retention Loops, Monetization Strategy, Product Analytics', 1, 'https://reforge.com/product-strategy'),
(4, 'Crucial Conversations for High-Stakes Workplace Scenarios', 'VitalSmarts Academy', 'Communication', 'formal_10', 16, 650, 'Intermediate', 'Practical dialogue tools for talking when stakes are high, opinions vary, and emotions run strong.', 'Conflict Resolution, Empathy, Stakeholder Communication, Negotiation', 1, 'https://vitalsmarts.com/crucial-conversations'),
(5, 'Modern Data Analytics with SQL, Python & dbt', 'DataCamp for Enterprise', 'Data & AI', 'formal_10', 30, 490, 'Intermediate', 'Learn modern data stack techniques to automate pipelines, perform cohort retention analyses, and build automated reporting pipelines.', 'Data-Driven Decision Making, SQL, Business Intelligence, Data Modeling', 1, 'https://datacamp.com/enterprise'),
(6, 'Strategic Talent Management & People Analytics', 'SHRM Executive Program', 'Leadership', 'formal_10', 20, 950, 'Intermediate', 'Frameworks for building employee retention programs, performance assessment matrices, and 9-box talent planning.', 'Talent Development, Succession Planning, Performance Management', 1, 'https://shrm.org/talent-management');

-- 9. Career Blueprints (4)
INSERT INTO `career_blueprints` (`id`, `name`, `target_role`, `department_name`, `period`, `career_vision`, `strengths`, `areas_for_growth`, `budget_allocated`, `goals_json`) VALUES
(1, 'Senior Engineer ➔ Technical Lead', 'Technical Lead / Staff Engineer', 'Engineering & Tech', 'H1-H2 2026', 'Transition from building standalone features to driving architectural vision, championing engineering standards, and mentoring junior to mid-level engineers.', 'Deep coding proficiency, system design fundamentals, high velocity delivery.', 'Delegating implementation tasks, managing technical debt roadmaps, facilitating RFC cross-team reviews.', 2500, '[{"title":"Lead cross-service asynchronous event bus architecture overhaul","framework_category":"experiential_70","description":"Author architecture RFC, run review with senior architects, and pilot migration on staging cluster.","priority":"high","estimated_hours":50,"cost":0,"success_criteria":"RFC approved by Tech Board with zero blocking architectural objections."},{"title":"Bi-weekly 1:1 technical mentorship for 2 junior engineers","framework_category":"social_20","description":"Review their pull requests, teach debugging methodologies, and help them unblock complex tickets.","priority":"medium","estimated_hours":24,"cost":0,"success_criteria":"Mentees successfully ship 2 features without direct intervention."},{"title":"AWS Certified Solutions Architect Professional Exam","framework_category":"formal_10","description":"Complete cloud architecture modules and pass official certification exam.","priority":"high","estimated_hours":40,"cost":850,"success_criteria":"Official passing certification score >= 750."}]'),
(2, 'Product Manager ➔ Senior Product Manager', 'Senior Product Manager', 'Product & Design', 'Annual 2026', 'Own full core conversion funnel, develop multi-quarter product roadmaps aligned with enterprise ARR goals, and institutionalize data experimentation.', 'Customer discovery interviews, agile sprint execution, high UX empathy.', 'Quantitative cohort analysis, financial unit economics modeling, executive pitch presentations.', 3000, '[{"title":"Overhaul customer onboarding funnel to drive +10% activation","framework_category":"experiential_70","description":"Coordinate cross-functional squad of engineering, UX design, and marketing to test 3 activation hypotheses.","priority":"high","estimated_hours":60,"cost":0,"success_criteria":"Statistically significant lift in 14-day retention metrics."}]'),
(3, 'Individual Contributor ➔ First-Time People Manager', 'Engineering / Team Manager', 'Engineering & Tech', 'H1 2026', 'Transition successfully into frontline people management, fostering high psychological safety, conducting impactful 1:1s, and guiding career growth for 5 direct reports.', 'Strong individual performance, dependable delivery, approachable team player.', 'Performance feedback delivery, resolving interpersonal friction, shifting from doing to enabling.', 2200, '[{"title":"Conduct structured bi-weekly 1:1s and quarterly career check-ins","framework_category":"experiential_70","description":"Implement agenda-driven 1-on-1s focused on goals, unblocking, and emotional wellness.","priority":"high","estimated_hours":35,"cost":0,"success_criteria":"100% completion of scheduled 1:1s with 90%+ positive team engagement survey."}]'),
(4, 'HR Specialist ➔ Strategic People Partner', 'People Operations Business Partner', 'People & Talent (HR)', 'Annual 2026', 'Become a trusted advisor to business leaders, using workforce analytics and talent frameworks to elevate retention, internal mobility, and manager effectiveness.', 'Empathetic communication, employee relations, company culture champion.', 'Data analytics, executive business case presentation, compensation structuring.', 2000, '[{"title":"Build and deploy company-wide Competency Matrix & IDP portal","framework_category":"experiential_70","description":"Collaborate with all 6 department heads to roll out individualized growth roadmaps for all employees.","priority":"high","estimated_hours":45,"cost":0,"success_criteria":"90% company adoption within 90 days of launch."}]');

-- 10. Target Roles (6)
INSERT INTO `target_roles` (`id`, `title`, `department`, `level`, `core_competencies`, `benchmark_target_score`, `target_annual_budget`, `experience_years`, `description`) VALUES
(1, 'Technical Lead / Staff Engineer', 'Engineering & Tech', 'Lead', 'Technical Architecture & Systems Design, Cross-Functional Project Delivery, People Leadership & Coaching', 5, 2500, '5-8 years', 'Serves as lead architect and tech decision maker, steering multi-service distributed systems, writing RFCs, and mentoring senior engineers.'),
(2, 'Senior Product Manager', 'Product & Design', 'Senior', 'Strategic Roadmapping & Prioritization, Data-Driven Decision Making, Stakeholder Communication & Influence', 5, 3000, '4-7 years', 'Directs high-impact product roadmaps, establishes quantitative retention loops, aligns cross-functional engineering and design squads.'),
(3, 'Director of People & Talent', 'People & Talent (HR)', 'Director', 'Talent Development & Succession Planning, People Leadership & Coaching, Conflict Resolution & Negotiation', 5, 2500, '7-10 years', 'Defines corporate talent development architecture, oversees leadership tracks, and advises executive committee on workforce strategy.'),
(4, 'Regional Sales Director', 'Sales & Client Growth', 'Director', 'Stakeholder Communication & Influence, People Leadership & Coaching, Strategic Roadmapping & Prioritization', 4, 2200, '6-9 years', 'Leads multi-million enterprise revenue territory, mentors team of Account Executives, and negotiates Fortune 500 contracts.'),
(5, 'Cloud Platform Engineer', 'Engineering & Tech', 'Senior', 'Technical Architecture & Systems Design, Cross-Functional Project Delivery', 4, 2000, '3-5 years', 'Builds and maintains Kubernetes, multi-region cloud infrastructure, Terraform IaC, and 99.99% high availability platforms.'),
(6, 'Customer Success Operations Lead', 'Customer Success', 'Lead', 'Data-Driven Decision Making, Stakeholder Communication & Influence, Cross-Functional Project Delivery', 4, 1800, '3-6 years', 'Architects customer health telemetry, onboarding playbooks, and escalations management for enterprise accounts.');

-- 11. System Settings (5)
INSERT INTO `system_settings` (`key`, `value`, `description`) VALUES
('default_language', 'it', 'Lingua predefinita del portale (it, en, es, fr, de)'),
('organization_name', 'TalentForge Enterprise', 'Nome aziendale dell ente'),
('project_specification', 'Opzione B - Piani di Sviluppo Risorse Umane (HRDP & IDP)', 'Project specification: Opzione B'),
('database_engine', 'MariaDB 10.11+ LTS / PostgreSQL 15+', 'Database engine architecture'),
('default_plan_period', 'Annual 2026', 'Periodo del ciclo di pianificazione predefinito');
