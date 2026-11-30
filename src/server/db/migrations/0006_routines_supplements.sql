CREATE TABLE `generic_favourites` (
	`food_id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `routine_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`routine_id` text NOT NULL,
	`routine_name` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`mode` text NOT NULL,
	`entry_ids` text NOT NULL,
	`replaced` text NOT NULL,
	`supplement_ids` text NOT NULL,
	`applied_at` integer NOT NULL,
	`undone_at` integer
);
--> statement-breakpoint
CREATE INDEX `routine_applications_date` ON `routine_applications` (`date`);--> statement-breakpoint
CREATE TABLE `routine_items` (
	`routine_id` text NOT NULL,
	`idx` integer NOT NULL,
	`meal` text NOT NULL,
	`food_id` text,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`basis` text NOT NULL,
	`per` text NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`serving_label` text,
	`serving_amount` real,
	PRIMARY KEY(`routine_id`, `idx`)
);
--> statement-breakpoint
CREATE TABLE `routine_supplements` (
	`routine_id` text NOT NULL,
	`supplement_id` text NOT NULL,
	`idx` integer NOT NULL,
	PRIMARY KEY(`routine_id`, `supplement_id`)
);
--> statement-breakpoint
CREATE TABLE `routines` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`note` text,
	`favourite` integer DEFAULT false NOT NULL,
	`weekdays` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `supplement_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`supplement_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`dose` real,
	`unit` text,
	`t_ms` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplement_logs_day` ON `supplement_logs` (`supplement_id`,`date`);--> statement-breakpoint
CREATE INDEX `supplement_logs_date` ON `supplement_logs` (`date`);--> statement-breakpoint
CREATE TABLE `supplement_plans` (
	`date` text NOT NULL,
	`supplement_id` text NOT NULL,
	`application_id` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`date`, `supplement_id`)
);
--> statement-breakpoint
CREATE TABLE `supplements` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`dose` real NOT NULL,
	`unit` text NOT NULL,
	`time_of_day` text,
	`note` text,
	`weekdays` text NOT NULL,
	`nutrients` text,
	`count_nutrients` integer DEFAULT false NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
