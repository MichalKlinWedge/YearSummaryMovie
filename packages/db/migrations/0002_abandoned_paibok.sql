CREATE TABLE `ai_limits` (
	`model` varchar(80) NOT NULL,
	`daily` int NOT NULL,
	`hit_at` datetime(3) NOT NULL,
	CONSTRAINT `ai_limits_model` PRIMARY KEY(`model`)
);
