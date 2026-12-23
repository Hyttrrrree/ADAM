CREATE TABLE `email_links` (
	`token` text PRIMARY KEY NOT NULL,
	`person` integer NOT NULL,
	`purpose` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`person`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `links_person_idx` ON `email_links` (`person`);--> statement-breakpoint
CREATE INDEX `links_expiry_idx` ON `email_links` (`expires`);--> statement-breakpoint
CREATE TABLE `removed_messages` (
	`message` integer PRIMARY KEY NOT NULL,
	`room` text NOT NULL,
	`removed` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `removed_room_idx` ON `removed_messages` (`room`,`removed`);--> statement-breakpoint
ALTER TABLE `users` ADD `verify_pending` integer DEFAULT 0 NOT NULL;