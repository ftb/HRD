CREATE TABLE `one_to_one_meetings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`held_on` varchar(10) NOT NULL,
	`topic` varchar(200) NOT NULL,
	`notes` text,
	`next_steps` text,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `one_to_one_meetings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `one_to_one_private_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meeting_id` int NOT NULL,
	`author_id` int NOT NULL,
	`body` text NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `one_to_one_private_notes_id` PRIMARY KEY(`id`),
	CONSTRAINT `one_to_one_private_author_uq` UNIQUE(`meeting_id`,`author_id`)
);
--> statement-breakpoint
ALTER TABLE `one_to_one_meetings` ADD CONSTRAINT `one_to_one_meetings_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `one_to_one_meetings` ADD CONSTRAINT `one_to_one_meetings_created_by_employees_id_fk` FOREIGN KEY (`created_by`) REFERENCES `employees`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `one_to_one_private_notes` ADD CONSTRAINT `one_to_one_private_notes_meeting_id_one_to_one_meetings_id_fk` FOREIGN KEY (`meeting_id`) REFERENCES `one_to_one_meetings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `one_to_one_private_notes` ADD CONSTRAINT `one_to_one_private_notes_author_id_employees_id_fk` FOREIGN KEY (`author_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `one_to_one_employee_idx` ON `one_to_one_meetings` (`employee_id`,`held_on`);