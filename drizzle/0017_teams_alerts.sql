ALTER TABLE `employees` ADD `notify_teams` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` ADD `teams_status` varchar(16);