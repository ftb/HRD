ALTER TABLE `employees` DROP FOREIGN KEY `employees_department_id_departments_id_fk`;
--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE set null ON UPDATE no action;