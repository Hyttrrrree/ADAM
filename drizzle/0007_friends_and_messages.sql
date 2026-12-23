CREATE TABLE `friendships` (
	`low` integer NOT NULL,
	`high` integer NOT NULL,
	`sender` integer NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`low`, `high`),
	FOREIGN KEY (`low`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`high`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sender`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `friend_high_idx` ON `friendships` (`high`);--> statement-breakpoint
CREATE TABLE `message_views` (
	`message` integer NOT NULL,
	`person` integer NOT NULL,
	`viewed` integer NOT NULL,
	PRIMARY KEY(`message`, `person`),
	FOREIGN KEY (`message`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `messages` ADD `edited` integer;--> statement-breakpoint
ALTER TABLE `messages` ADD `reply_to` integer REFERENCES messages(id);--> statement-breakpoint
ALTER TABLE `messages` ADD `forwarded` integer DEFAULT 0 NOT NULL;