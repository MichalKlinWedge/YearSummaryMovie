ALTER TABLE `films` ADD `name` varchar(160) NOT NULL;--> statement-breakpoint
-- Dotychczasowe filmy stają się scenariuszami o nazwie takiej jak tytuł.
UPDATE `films` SET `name` = `title`;