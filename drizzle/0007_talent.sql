CREATE TABLE `key_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(200) NOT NULL,
	`department_id` int,
	`description` text,
	`incumbent_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `key_roles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `succession_candidates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`role_id` int NOT NULL,
	`employee_id` int NOT NULL,
	`readiness` varchar(20) NOT NULL,
	`notes` text,
	`added_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `succession_candidates_id` PRIMARY KEY(`id`),
	CONSTRAINT `succession_candidates_unique` UNIQUE(`role_id`,`employee_id`)
);
--> statement-breakpoint
CREATE TABLE `talent_assessments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`performance` int,
	`potential` int,
	`flight_risk` int,
	`loss_impact` int,
	`notes` text,
	`updated_by` int,
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `talent_assessments_id` PRIMARY KEY(`id`),
	CONSTRAINT `talent_assessments_employee_id_unique` UNIQUE(`employee_id`)
);
--> statement-breakpoint
CREATE TABLE `talent_pool_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pool_id` int NOT NULL,
	`employee_id` int NOT NULL,
	`added_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `talent_pool_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `talent_pool_members_unique` UNIQUE(`pool_id`,`employee_id`)
);
--> statement-breakpoint
CREATE TABLE `talent_pools` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(150) NOT NULL,
	`description` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `talent_pools_id` PRIMARY KEY(`id`),
	CONSTRAINT `talent_pools_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `key_roles` ADD CONSTRAINT `key_roles_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `key_roles` ADD CONSTRAINT `key_roles_incumbent_id_employees_id_fk` FOREIGN KEY (`incumbent_id`) REFERENCES `employees`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `succession_candidates` ADD CONSTRAINT `succession_candidates_role_id_key_roles_id_fk` FOREIGN KEY (`role_id`) REFERENCES `key_roles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `succession_candidates` ADD CONSTRAINT `succession_candidates_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `talent_assessments` ADD CONSTRAINT `talent_assessments_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `talent_pool_members` ADD CONSTRAINT `talent_pool_members_pool_id_talent_pools_id_fk` FOREIGN KEY (`pool_id`) REFERENCES `talent_pools`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `talent_pool_members` ADD CONSTRAINT `talent_pool_members_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;