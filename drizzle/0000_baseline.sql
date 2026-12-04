CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`actor_id` int,
	`actor_name` text,
	`action` varchar(255) NOT NULL,
	`entity` varchar(255),
	`entity_id` int,
	`details` text,
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `career_blueprints` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` text NOT NULL,
	`target_role` text NOT NULL,
	`department_name` text NOT NULL,
	`period` varchar(255) NOT NULL DEFAULT 'Annual 2026',
	`career_vision` text,
	`strengths` text,
	`areas_for_growth` text,
	`budget_allocated` int NOT NULL DEFAULT 2500,
	`goals_json` text NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `career_blueprints_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `competencies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`benchmarks` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `competencies_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `departments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` text NOT NULL,
	`code` varchar(255) NOT NULL,
	`budget` int NOT NULL DEFAULT 25000,
	`description` text,
	`icon` varchar(255) NOT NULL DEFAULT 'Briefcase',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `departments_id` PRIMARY KEY(`id`),
	CONSTRAINT `departments_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `development_plans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`title` text NOT NULL,
	`period` text NOT NULL,
	`target_role` text NOT NULL,
	`status` varchar(255) NOT NULL DEFAULT 'in_progress',
	`priority` varchar(255) NOT NULL DEFAULT 'medium',
	`career_vision` text,
	`strengths` text,
	`areas_for_growth` text,
	`budget_allocated` int NOT NULL DEFAULT 2000,
	`budget_spent` int NOT NULL DEFAULT 0,
	`mentor_name` text,
	`mentor_title` text,
	`completion_percentage` int NOT NULL DEFAULT 0,
	`start_date` text,
	`target_completion_date` text,
	`manager_signoff` boolean NOT NULL DEFAULT false,
	`employee_signoff` boolean NOT NULL DEFAULT false,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `development_plans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employee_competencies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`competency_id` int NOT NULL,
	`current_score` int NOT NULL DEFAULT 1,
	`target_score` int NOT NULL DEFAULT 4,
	`notes` text,
	`last_assessed_date` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `employee_competencies_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` text NOT NULL,
	`email` varchar(255) NOT NULL,
	`password` varchar(255) NOT NULL,
	`must_change_password` boolean NOT NULL DEFAULT false,
	`role` varchar(255) NOT NULL DEFAULT 'employee',
	`preferred_language` varchar(255) NOT NULL DEFAULT 'it',
	`department_id` int,
	`title` text NOT NULL,
	`level` varchar(255) NOT NULL DEFAULT 'Mid-Level',
	`manager_id` int,
	`manager_name` text,
	`avatar_url` text,
	`hire_date` text,
	`bio` text,
	`phone` text,
	`location` text,
	`linkedin_url` text,
	`github_url` text,
	`portfolio_url` text,
	`work_experience` text,
	`education` text,
	`certifications` text,
	`skills` text,
	`spoken_languages` text,
	`status` varchar(255) NOT NULL DEFAULT 'active',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `employees_id` PRIMARY KEY(`id`),
	CONSTRAINT `employees_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `login_throttle` (
	`key` varchar(64) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`first_attempt_at` bigint NOT NULL,
	`locked_until` bigint,
	CONSTRAINT `login_throttle_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `password_reset_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` bigint NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `password_reset_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `password_reset_tokens_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `plan_goals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`plan_id` int NOT NULL,
	`title` text NOT NULL,
	`framework_category` text NOT NULL,
	`description` text,
	`target_date` text,
	`status` varchar(255) NOT NULL DEFAULT 'not_started',
	`priority` varchar(255) NOT NULL DEFAULT 'medium',
	`success_criteria` text,
	`evidence_notes` text,
	`estimated_hours` int DEFAULT 10,
	`cost` int DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plan_goals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plan_reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`plan_id` int NOT NULL,
	`reviewer_name` text NOT NULL,
	`reviewer_role` text NOT NULL,
	`review_date` text NOT NULL,
	`overall_rating` varchar(255) NOT NULL DEFAULT 'On Track',
	`key_achievements` text,
	`feedback` text NOT NULL,
	`employee_reflections` text,
	`next_milestones` text,
	`status` varchar(255) NOT NULL DEFAULT 'completed',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plan_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`employee_id` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`last_seen_at` bigint NOT NULL,
	`expires_at` bigint NOT NULL,
	`user_agent` varchar(255),
	`ip` varchar(45),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `system_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`description` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `system_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `system_settings_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `target_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` text NOT NULL,
	`department` text NOT NULL,
	`level` varchar(255) NOT NULL DEFAULT 'Senior',
	`core_competencies` text,
	`benchmark_target_score` int NOT NULL DEFAULT 4,
	`target_annual_budget` int NOT NULL DEFAULT 2500,
	`experience_years` varchar(255) DEFAULT '3-5 years',
	`description` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `target_roles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `training_courses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` text NOT NULL,
	`provider` text NOT NULL,
	`category` text NOT NULL,
	`framework_category` varchar(255) NOT NULL DEFAULT 'formal_10',
	`duration_hours` int NOT NULL DEFAULT 12,
	`cost` int NOT NULL DEFAULT 450,
	`level` varchar(255) NOT NULL DEFAULT 'Intermediate',
	`description` text NOT NULL,
	`skills_covered` text,
	`certification_offered` boolean NOT NULL DEFAULT true,
	`url` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `training_courses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `development_plans` ADD CONSTRAINT `development_plans_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_competencies` ADD CONSTRAINT `employee_competencies_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_competencies` ADD CONSTRAINT `employee_competencies_competency_id_competencies_id_fk` FOREIGN KEY (`competency_id`) REFERENCES `competencies`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `plan_goals` ADD CONSTRAINT `plan_goals_plan_id_development_plans_id_fk` FOREIGN KEY (`plan_id`) REFERENCES `development_plans`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `plan_reviews` ADD CONSTRAINT `plan_reviews_plan_id_development_plans_id_fk` FOREIGN KEY (`plan_id`) REFERENCES `development_plans`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;