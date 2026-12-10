-- New reviews are inserted as 'pending' by the app (see schema.ts); the
-- 'approved' default here only keeps reviews that are already live today
-- live after the migration — they were published under the old rules.
ALTER TABLE `reviews` ADD `status` text DEFAULT 'approved' NOT NULL;
