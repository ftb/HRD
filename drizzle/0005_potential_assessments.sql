CREATE TABLE `potential_assessments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`file_name` varchar(255) NOT NULL,
	`mime_type` varchar(100) NOT NULL,
	`size` int NOT NULL,
	`content` longblob NOT NULL,
	`uploaded_by` int,
	`uploaded_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `potential_assessments_id` PRIMARY KEY(`id`),
	CONSTRAINT `potential_assessments_employee_id_unique` UNIQUE(`employee_id`)
);
--> statement-breakpoint
ALTER TABLE `potential_assessments` ADD CONSTRAINT `potential_assessments_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;