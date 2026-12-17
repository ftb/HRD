CREATE TABLE `plan_key_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`objective_id` int NOT NULL,
	`title` text NOT NULL,
	`unit` varchar(32) NOT NULL DEFAULT '',
	`start_value` double NOT NULL DEFAULT 0,
	`target_value` double NOT NULL,
	`current_value` double NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plan_key_results_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plan_objectives` (
	`id` int AUTO_INCREMENT NOT NULL,
	`plan_id` int NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plan_objectives_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `plan_goals` ADD `key_result_id` int;--> statement-breakpoint
ALTER TABLE `plan_key_results` ADD CONSTRAINT `plan_key_results_objective_id_plan_objectives_id_fk` FOREIGN KEY (`objective_id`) REFERENCES `plan_objectives`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `plan_objectives` ADD CONSTRAINT `plan_objectives_plan_id_development_plans_id_fk` FOREIGN KEY (`plan_id`) REFERENCES `development_plans`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `plan_goals` ADD CONSTRAINT `plan_goals_key_result_id_plan_key_results_id_fk` FOREIGN KEY (`key_result_id`) REFERENCES `plan_key_results`(`id`) ON DELETE set null ON UPDATE no action;