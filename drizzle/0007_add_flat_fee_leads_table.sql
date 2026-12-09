CREATE TABLE `flat_fee_leads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text NOT NULL,
	`truck_type` text NOT NULL,
	`mc_number` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
