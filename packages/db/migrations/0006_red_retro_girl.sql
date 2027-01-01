ALTER TABLE `ai_limits` ADD `account` tinyint DEFAULT 1 NOT NULL FIRST;--> statement-breakpoint
ALTER TABLE `ai_limits` DROP PRIMARY KEY, ADD PRIMARY KEY(`account`,`model`);--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `account` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `ai_account` tinyint DEFAULT 1 NOT NULL;