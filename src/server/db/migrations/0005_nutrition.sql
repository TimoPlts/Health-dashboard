CREATE TABLE `diary_days` (
	`date` text PRIMARY KEY NOT NULL,
	`complete` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `diary_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`meal` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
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
	`status` text DEFAULT 'eaten' NOT NULL,
	`time_ms` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `diary_entries_date` ON `diary_entries` (`date`);--> statement-breakpoint
CREATE INDEX `diary_entries_food` ON `diary_entries` (`food_id`);--> statement-breakpoint
CREATE TABLE `food_barcodes` (
	`code` text PRIMARY KEY NOT NULL,
	`food_id` text NOT NULL,
	`kind` text NOT NULL,
	`weight_encoded` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `food_barcodes_food` ON `food_barcodes` (`food_id`);--> statement-breakpoint
CREATE TABLE `food_cache` (
	`provider` text NOT NULL,
	`code` text NOT NULL,
	`status` text NOT NULL,
	`record` text,
	`fetched_at` integer NOT NULL,
	PRIMARY KEY(`provider`, `code`)
);
--> statement-breakpoint
CREATE TABLE `food_images` (
	`id` text PRIMARY KEY NOT NULL,
	`mime` text NOT NULL,
	`data` blob NOT NULL,
	`source_url` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `foods` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`basis` text NOT NULL,
	`nutrients` text NOT NULL,
	`servings` text NOT NULL,
	`provider` text,
	`provider_code` text,
	`corrected` text NOT NULL,
	`verified` integer DEFAULT false NOT NULL,
	`energy_from_kj` integer DEFAULT false NOT NULL,
	`image_id` text,
	`favourite` integer DEFAULT false NOT NULL,
	`recipe` text,
	`note` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `foods_name` ON `foods` (`name`);--> statement-breakpoint
CREATE INDEX `foods_provider` ON `foods` (`provider`,`provider_code`);--> statement-breakpoint
CREATE TABLE `recipe_items` (
	`recipe_id` text NOT NULL,
	`idx` integer NOT NULL,
	`food_id` text,
	`name` text NOT NULL,
	`basis` text NOT NULL,
	`per` text NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`serving_label` text,
	`serving_amount` real,
	PRIMARY KEY(`recipe_id`, `idx`)
);
--> statement-breakpoint
CREATE TABLE `water_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`ml` real NOT NULL,
	`t_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `water_entries_date` ON `water_entries` (`date`);