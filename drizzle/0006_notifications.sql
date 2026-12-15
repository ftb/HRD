CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`kind` varchar(40) NOT NULL,
	`plan_id` int,
	`dedupe_key` varchar(160) NOT NULL,
	`params` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`read_at` timestamp,
	`email_status` varchar(16),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `notifications_employee_dedupe` UNIQUE(`employee_id`,`dedupe_key`)
);
--> statement-breakpoint
ALTER TABLE `employees` ADD `notify_email` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_plan_id_development_plans_id_fk` FOREIGN KEY (`plan_id`) REFERENCES `development_plans`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `notifications_employee_created` ON `notifications` (`employee_id`,`created_at`);