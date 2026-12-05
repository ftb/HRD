CREATE TABLE `sso_identities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employee_id` int NOT NULL,
	`issuer` varchar(255) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`last_login_at` bigint,
	CONSTRAINT `sso_identities_id` PRIMARY KEY(`id`),
	CONSTRAINT `sso_identity_unique` UNIQUE(`issuer`,`subject`),
	CONSTRAINT `sso_identity_employee` UNIQUE(`employee_id`,`issuer`)
);
--> statement-breakpoint
ALTER TABLE `employees` ADD `deactivated_at` bigint;--> statement-breakpoint
ALTER TABLE `employees` ADD `scim_external_id` varchar(255);--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_scim_external_id_unique` UNIQUE(`scim_external_id`);--> statement-breakpoint
ALTER TABLE `sso_identities` ADD CONSTRAINT `sso_identities_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE cascade ON UPDATE no action;