ALTER TABLE `categories` ADD `parent` integer REFERENCES categories(id);--> statement-breakpoint
CREATE INDEX `categories_parent_idx` ON `categories` (`parent`);--> statement-breakpoint
ALTER TABLE `users` ADD `nickname` text;--> statement-breakpoint
ALTER TABLE `users` ADD `nick_key` text;--> statement-breakpoint
ALTER TABLE `users` ADD `bio` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `avatar` text;--> statement-breakpoint
CREATE UNIQUE INDEX `users_nick_key_unique` ON `users` (`nick_key`);