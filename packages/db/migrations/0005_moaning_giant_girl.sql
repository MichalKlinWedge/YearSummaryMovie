ALTER TABLE `users` ADD `ai_text` varchar(80);--> statement-breakpoint
ALTER TABLE `users` ADD `ai_speech` varchar(80);--> statement-breakpoint
UPDATE `users` SET
  `ai_text` = (SELECT JSON_UNQUOTE(JSON_EXTRACT(p.`settings`, '$.aiText')) FROM `year_projects` p WHERE p.`user_id` = `users`.`id` AND JSON_EXTRACT(p.`settings`, '$.aiText') IS NOT NULL ORDER BY p.`year` DESC, p.`created_at` DESC LIMIT 1),
  `ai_speech` = (SELECT JSON_UNQUOTE(JSON_EXTRACT(p.`settings`, '$.aiSpeech')) FROM `year_projects` p WHERE p.`user_id` = `users`.`id` AND JSON_EXTRACT(p.`settings`, '$.aiSpeech') IS NOT NULL ORDER BY p.`year` DESC, p.`created_at` DESC LIMIT 1);
