CREATE TABLE IF NOT EXISTS `flavour_profiles` (
	`key` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`sku_id` text REFERENCES `skus`(`id`),
	`category` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`key_ingredients_json` text DEFAULT '[]' NOT NULL,
	`flag_nuts` integer DEFAULT 0 NOT NULL,
	`flag_fruit` integer DEFAULT 0 NOT NULL,
	`flag_alcohol` integer DEFAULT 0 NOT NULL,
	`flag_dairy` integer DEFAULT 0 NOT NULL,
	`flag_gluten` integer DEFAULT 0 NOT NULL,
	`flag_coffee` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_flavour_profiles_sku_id` ON `flavour_profiles` (`sku_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_flavour_profiles_category` ON `flavour_profiles` (`category`, `sort_order`);
