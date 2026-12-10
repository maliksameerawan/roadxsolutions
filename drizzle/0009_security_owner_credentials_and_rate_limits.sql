CREATE TABLE `owner_credentials` (
	`id` integer PRIMARY KEY NOT NULL,
	`verifier` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rate_limit_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`action` text NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `document_uploads` ADD `file_hash` text DEFAULT '' NOT NULL;
