CREATE TABLE `communication_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient` text DEFAULT '' NOT NULL,
	`recipient_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `plan_releases` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`week` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` text NOT NULL,
	`actor` text NOT NULL,
	`source_revision` integer NOT NULL,
	`object_key` text NOT NULL,
	`recipient` text DEFAULT '' NOT NULL,
	`recipient_name` text DEFAULT '' NOT NULL,
	`email_status` text DEFAULT 'not_requested' NOT NULL,
	`email_id` text,
	`email_error` text,
	`email_at` text,
	`request_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_releases_request_id_unique` ON `plan_releases` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `release_week_version` ON `plan_releases` (`kind`,`week`,`version`);