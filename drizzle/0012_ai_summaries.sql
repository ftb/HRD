CREATE TABLE `ai_summaries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` varchar(16) NOT NULL,
	`subject_id` int NOT NULL,
	`language` varchar(8) NOT NULL,
	`input_hash` varchar(64) NOT NULL,
	`text` text NOT NULL,
	`provider` varchar(32) NOT NULL,
	`model` varchar(100) NOT NULL,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_summaries_id` PRIMARY KEY(`id`),
	CONSTRAINT `ai_summaries_key_uq` UNIQUE(`kind`,`subject_id`,`language`,`input_hash`)
);
--> statement-breakpoint
ALTER TABLE `ai_summaries` ADD CONSTRAINT `ai_summaries_created_by_employees_id_fk` FOREIGN KEY (`created_by`) REFERENCES `employees`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ai_summaries_created_idx` ON `ai_summaries` (`created_at`);--> statement-breakpoint
CREATE INDEX `ai_summaries_user_idx` ON `ai_summaries` (`created_by`,`created_at`);