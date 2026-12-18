CREATE TABLE `recognitions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipient_id` int NOT NULL,
	`giver_id` int,
	`message` text NOT NULL,
	`value` varchar(32),
	`visibility` varchar(16) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `recognitions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `recognitions` ADD CONSTRAINT `recognitions_recipient_id_employees_id_fk` FOREIGN KEY (`recipient_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recognitions` ADD CONSTRAINT `recognitions_giver_id_employees_id_fk` FOREIGN KEY (`giver_id`) REFERENCES `employees`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `recognitions_recipient_idx` ON `recognitions` (`recipient_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `recognitions_visibility_idx` ON `recognitions` (`visibility`,`id`);--> statement-breakpoint
CREATE INDEX `recognitions_giver_idx` ON `recognitions` (`giver_id`,`created_at`);