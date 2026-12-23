CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`normalized` text NOT NULL,
	`caption` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_normalized_unique` ON `categories` (`normalized`);--> statement-breakpoint
ALTER TABLE `records` ADD `category` integer REFERENCES categories(id);--> statement-breakpoint
CREATE INDEX `records_category_idx` ON `records` (`category`,`id`);