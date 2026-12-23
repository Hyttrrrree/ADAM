CREATE TABLE `comment_reactions` (
	`comment` integer NOT NULL,
	`author` integer NOT NULL,
	`emoji` text NOT NULL,
	PRIMARY KEY(`comment`, `author`),
	FOREIGN KEY (`comment`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `category_preferences` (
	`person` integer NOT NULL,
	`category` integer NOT NULL,
	`favorite` integer DEFAULT 0 NOT NULL,
	`hidden` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`person`, `category`),
	FOREIGN KEY (`person`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `preferences_category_idx` ON `category_preferences` (`category`);--> statement-breakpoint
ALTER TABLE `comments` ADD `edited` integer;--> statement-breakpoint
ALTER TABLE `comments` ADD `parent` integer REFERENCES comments(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `comments_parent_idx` ON `comments` (`parent`);