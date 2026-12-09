CREATE TABLE `driver_applications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`license_type` text NOT NULL,
	`state` text NOT NULL,
	`created_at` integer NOT NULL
);
