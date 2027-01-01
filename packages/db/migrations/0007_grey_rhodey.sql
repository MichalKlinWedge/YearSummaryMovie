CREATE TABLE `trip_starts` (
	`id` binary(16) NOT NULL,
	`trip_id` binary(16) NOT NULL,
	`name` varchar(160) NOT NULL,
	`country` varchar(2),
	`lat` double NOT NULL,
	`lng` double NOT NULL,
	CONSTRAINT `trip_starts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `trip_legs` ADD `start_id` binary(16);--> statement-breakpoint
ALTER TABLE `trip_people` ADD `start_id` binary(16);--> statement-breakpoint
ALTER TABLE `trip_starts` ADD CONSTRAINT `trip_starts_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `starts_trip` ON `trip_starts` (`trip_id`);--> statement-breakpoint
ALTER TABLE `trip_legs` ADD CONSTRAINT `trip_legs_start_id_trip_starts_id_fk` FOREIGN KEY (`start_id`) REFERENCES `trip_starts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_people` ADD CONSTRAINT `trip_people_start_id_trip_starts_id_fk` FOREIGN KEY (`start_id`) REFERENCES `trip_starts`(`id`) ON DELETE set null ON UPDATE no action;