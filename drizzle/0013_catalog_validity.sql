ALTER TABLE `career_blueprints` ADD `active` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `career_blueprints` ADD `valid_from` text;--> statement-breakpoint
ALTER TABLE `career_blueprints` ADD `valid_to` text;--> statement-breakpoint
ALTER TABLE `competencies` ADD `active` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `competencies` ADD `valid_from` text;--> statement-breakpoint
ALTER TABLE `competencies` ADD `valid_to` text;--> statement-breakpoint
ALTER TABLE `target_roles` ADD `active` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `target_roles` ADD `valid_from` text;--> statement-breakpoint
ALTER TABLE `target_roles` ADD `valid_to` text;--> statement-breakpoint
ALTER TABLE `training_courses` ADD `active` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `training_courses` ADD `valid_from` text;--> statement-breakpoint
ALTER TABLE `training_courses` ADD `valid_to` text;