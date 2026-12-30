CREATE TABLE `ai_runs` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`purpose` varchar(40) NOT NULL,
	`model` varchar(80) NOT NULL,
	`input_tokens` int NOT NULL,
	`output_tokens` int NOT NULL,
	`ok` boolean NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `ai_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `facts` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`trip_id` binary(16),
	`fact_key` varchar(190) NOT NULL,
	`text` varchar(1000) NOT NULL,
	`value` double,
	`unit` varchar(16),
	`source` enum('exif','gpx','ep','user','computed','ai_vision','weather') NOT NULL,
	`state` enum('proposed','confirmed','rejected') NOT NULL,
	CONSTRAINT `facts_id` PRIMARY KEY(`id`),
	CONSTRAINT `facts_key` UNIQUE(`project_id`,`fact_key`)
);
--> statement-breakpoint
CREATE TABLE `film_versions` (
	`id` binary(16) NOT NULL,
	`film_id` binary(16) NOT NULL,
	`number` int NOT NULL,
	`script` json NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `film_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `versions_number` UNIQUE(`film_id`,`number`)
);
--> statement-breakpoint
CREATE TABLE `films` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`kind` enum('film','short') NOT NULL DEFAULT 'film',
	`title` varchar(160) NOT NULL,
	`concept` varchar(32) NOT NULL,
	`length_s` int NOT NULL,
	`format` enum('16:9','9:16') NOT NULL,
	`tone` varchar(32) NOT NULL,
	`voice` varchar(40) NOT NULL,
	`theme` enum('atlas','noc','ocean','retro') NOT NULL,
	`subtitles` boolean NOT NULL DEFAULT true,
	`music` json,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `films_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `homes` (
	`id` binary(16) NOT NULL,
	`user_id` binary(16) NOT NULL,
	`name` varchar(120) NOT NULL,
	`country` varchar(2),
	`lat` double NOT NULL,
	`lng` double NOT NULL,
	`shown_lat` double NOT NULL,
	`shown_lng` double NOT NULL,
	`valid_from` date,
	`valid_to` date,
	CONSTRAINT `homes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`type` enum('media','detect','photos_ai','concepts','script','voice','render','import_ep','weather','beat') NOT NULL,
	`data` json NOT NULL,
	`state` enum('queued','running','done','failed') NOT NULL DEFAULT 'queued',
	`progress` double NOT NULL DEFAULT 0,
	`step` varchar(160),
	`attempts` int NOT NULL DEFAULT 0,
	`run_after` datetime(3) NOT NULL,
	`locked_until` datetime(3),
	`error` varchar(1000),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `trip_legs` (
	`id` binary(16) NOT NULL,
	`trip_id` binary(16) NOT NULL,
	`position` int NOT NULL,
	`from_stop_id` binary(16),
	`to_stop_id` binary(16),
	`mode` enum('flight','car','train','bus','ferry','bike','walk') NOT NULL,
	`km` double NOT NULL,
	`date` date,
	`track` boolean NOT NULL DEFAULT false,
	`name` varchar(160),
	`line` json,
	`ascent_m` int,
	`profile` json,
	CONSTRAINT `trip_legs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `media` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`trip_id` binary(16),
	`type` enum('photo','video') NOT NULL,
	`state` enum('new','ready','failed') NOT NULL DEFAULT 'new',
	`error` varchar(255),
	`name` varchar(255) NOT NULL,
	`dir` varchar(255) NOT NULL,
	`original` varchar(80) NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`taken_at` datetime,
	`taken_local` varchar(19),
	`tz` varchar(64),
	`lat` double,
	`lng` double,
	`guessed` boolean NOT NULL DEFAULT false,
	`width` int,
	`height` int,
	`seconds` double,
	`sharpness` double,
	`dhash` varchar(16),
	`score` double NOT NULL DEFAULT 0.5,
	`favorite` boolean NOT NULL DEFAULT false,
	`hidden` boolean NOT NULL DEFAULT false,
	`hidden_why` enum('user','duplicate','blurry'),
	`caption` varchar(255),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `media_id` PRIMARY KEY(`id`),
	CONSTRAINT `media_sha` UNIQUE(`project_id`,`sha256`)
);
--> statement-breakpoint
CREATE TABLE `media_analysis` (
	`media_id` binary(16) NOT NULL,
	`description` varchar(500) NOT NULL,
	`quality` double NOT NULL,
	`model` varchar(80) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `media_analysis_media_id` PRIMARY KEY(`media_id`)
);
--> statement-breakpoint
CREATE TABLE `narrations` (
	`film_id` binary(16) NOT NULL,
	`hash` varchar(40) NOT NULL,
	`file` varchar(255) NOT NULL,
	`ms` int NOT NULL,
	`model` varchar(80) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `narrations_film_id_hash_pk` PRIMARY KEY(`film_id`,`hash`)
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`id` binary(16) NOT NULL,
	`trip_id` binary(16) NOT NULL,
	`date` date,
	`question` varchar(160),
	`text` text NOT NULL,
	`source` enum('exif','gpx','ep','user','computed','ai_vision','weather') NOT NULL DEFAULT 'user',
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `people` (
	`id` binary(16) NOT NULL,
	`user_id` binary(16) NOT NULL,
	`name` varchar(80) NOT NULL,
	`consent` boolean NOT NULL DEFAULT true,
	CONSTRAINT `people_id` PRIMARY KEY(`id`),
	CONSTRAINT `people_name` UNIQUE(`user_id`,`name`)
);
--> statement-breakpoint
CREATE TABLE `year_projects` (
	`id` binary(16) NOT NULL,
	`user_id` binary(16) NOT NULL,
	`year` int NOT NULL,
	`title` varchar(160) NOT NULL,
	`settings` json NOT NULL,
	`concepts` json,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `year_projects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `renders` (
	`id` binary(16) NOT NULL,
	`film_id` binary(16) NOT NULL,
	`version_id` binary(16) NOT NULL,
	`quality` enum('draft','full') NOT NULL,
	`state` enum('queued','running','done','failed') NOT NULL DEFAULT 'queued',
	`progress` double NOT NULL DEFAULT 0,
	`step` varchar(160),
	`file` varchar(255),
	`bytes` double,
	`seconds` double,
	`error` varchar(1000),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `renders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `scenes` (
	`id` binary(16) NOT NULL,
	`film_id` binary(16) NOT NULL,
	`position` double NOT NULL,
	`type` varchar(24) NOT NULL,
	`trip_id` binary(16),
	`params` json NOT NULL,
	`text` text NOT NULL,
	`locked` boolean NOT NULL DEFAULT false,
	`fact_ids` json NOT NULL,
	CONSTRAINT `scenes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` varchar(64) NOT NULL,
	`user_id` binary(16) NOT NULL,
	`expires_at` datetime NOT NULL,
	CONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `share_links` (
	`id` binary(16) NOT NULL,
	`render_id` binary(16) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `share_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `share_links_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `trip_stops` (
	`id` binary(16) NOT NULL,
	`trip_id` binary(16) NOT NULL,
	`position` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`country` varchar(2),
	`lat` double NOT NULL,
	`lng` double NOT NULL,
	`from_date` date,
	`to_date` date,
	CONSTRAINT `trip_stops_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `trip_people` (
	`trip_id` binary(16) NOT NULL,
	`person_id` binary(16) NOT NULL,
	CONSTRAINT `trip_people_trip_id_person_id_pk` PRIMARY KEY(`trip_id`,`person_id`)
);
--> statement-breakpoint
CREATE TABLE `trips` (
	`id` binary(16) NOT NULL,
	`project_id` binary(16) NOT NULL,
	`title` varchar(160) NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`kind` enum('gory','morze','miasto','natura','rodzina','znajomi','zima','inne') NOT NULL DEFAULT 'inne',
	`rating` int,
	`weight` double,
	`state` enum('proposed','confirmed','rejected') NOT NULL DEFAULT 'proposed',
	`source` enum('exif','gpx','ep','user','computed','ai_vision','weather') NOT NULL,
	`external_id` varchar(64),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `trips_id` PRIMARY KEY(`id`),
	CONSTRAINT `trips_external` UNIQUE(`project_id`,`external_id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` binary(16) NOT NULL,
	`email` varchar(190) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`role` enum('admin','user') NOT NULL DEFAULT 'user',
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `ai_runs` ADD CONSTRAINT `ai_runs_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `facts` ADD CONSTRAINT `facts_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `facts` ADD CONSTRAINT `facts_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `film_versions` ADD CONSTRAINT `film_versions_film_id_films_id_fk` FOREIGN KEY (`film_id`) REFERENCES `films`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `films` ADD CONSTRAINT `films_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `homes` ADD CONSTRAINT `homes_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_legs` ADD CONSTRAINT `trip_legs_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_legs` ADD CONSTRAINT `trip_legs_from_stop_id_trip_stops_id_fk` FOREIGN KEY (`from_stop_id`) REFERENCES `trip_stops`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_legs` ADD CONSTRAINT `trip_legs_to_stop_id_trip_stops_id_fk` FOREIGN KEY (`to_stop_id`) REFERENCES `trip_stops`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media` ADD CONSTRAINT `media_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media` ADD CONSTRAINT `media_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media_analysis` ADD CONSTRAINT `media_analysis_media_id_media_id_fk` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `narrations` ADD CONSTRAINT `narrations_film_id_films_id_fk` FOREIGN KEY (`film_id`) REFERENCES `films`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notes` ADD CONSTRAINT `notes_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `people` ADD CONSTRAINT `people_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `year_projects` ADD CONSTRAINT `year_projects_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `renders` ADD CONSTRAINT `renders_film_id_films_id_fk` FOREIGN KEY (`film_id`) REFERENCES `films`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `renders` ADD CONSTRAINT `renders_version_id_film_versions_id_fk` FOREIGN KEY (`version_id`) REFERENCES `film_versions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `scenes` ADD CONSTRAINT `scenes_film_id_films_id_fk` FOREIGN KEY (`film_id`) REFERENCES `films`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `scenes` ADD CONSTRAINT `scenes_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `share_links` ADD CONSTRAINT `share_links_render_id_renders_id_fk` FOREIGN KEY (`render_id`) REFERENCES `renders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_stops` ADD CONSTRAINT `trip_stops_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_people` ADD CONSTRAINT `trip_people_trip_id_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trip_people` ADD CONSTRAINT `trip_people_person_id_people_id_fk` FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trips` ADD CONSTRAINT `trips_project_id_year_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `year_projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ai_project` ON `ai_runs` (`project_id`);--> statement-breakpoint
CREATE INDEX `films_project` ON `films` (`project_id`);--> statement-breakpoint
CREATE INDEX `jobs_queue` ON `jobs` (`state`,`run_after`);--> statement-breakpoint
CREATE INDEX `jobs_project` ON `jobs` (`project_id`,`state`);--> statement-breakpoint
CREATE INDEX `legs_trip` ON `trip_legs` (`trip_id`,`position`);--> statement-breakpoint
CREATE INDEX `media_trip` ON `media` (`trip_id`,`taken_at`);--> statement-breakpoint
CREATE INDEX `notes_trip` ON `notes` (`trip_id`);--> statement-breakpoint
CREATE INDEX `projects_user` ON `year_projects` (`user_id`,`year`);--> statement-breakpoint
CREATE INDEX `renders_film` ON `renders` (`film_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `scenes_film` ON `scenes` (`film_id`,`position`);--> statement-breakpoint
CREATE INDEX `stops_trip` ON `trip_stops` (`trip_id`,`position`);--> statement-breakpoint
CREATE INDEX `trips_project` ON `trips` (`project_id`,`start_date`);