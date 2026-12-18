CREATE TABLE `admin_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'owner' NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_users_email_unique` ON `admin_users` (`email`);--> statement-breakpoint
CREATE TABLE `box_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`short_label` text NOT NULL,
	`praline_line` text DEFAULT 'art' NOT NULL,
	`price_idr` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`themable` integer DEFAULT 1 NOT NULL,
	`topper_json` text,
	`cup_grid_json` text,
	`slots_json` text NOT NULL,
	`packaging_sku_id` text NOT NULL,
	`is_seasonal` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`packaging_sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `catalog_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`collection` text NOT NULL,
	`product_kind` text NOT NULL,
	`description` text NOT NULL,
	`price_idr` integer NOT NULL,
	`image_url` text NOT NULL,
	`box_template_id` text,
	`theme_id` text,
	`topper_id` text,
	`default_slots_json` text,
	`fixed_components_json` text,
	`options_json` text,
	`is_featured` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `delivery_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_address` text NOT NULL,
	`origin_lat` real NOT NULL,
	`origin_lng` real NOT NULL,
	`open_hour_wita` integer DEFAULT 9 NOT NULL,
	`close_hour_wita` integer DEFAULT 19 NOT NULL,
	`instant_base_idr` integer DEFAULT 14000 NOT NULL,
	`instant_per_km_idr` integer DEFAULT 3000 NOT NULL,
	`sameday_base_idr` integer DEFAULT 12000 NOT NULL,
	`sameday_per_km_idr` integer DEFAULT 1500 NOT NULL,
	`scheduled_buffer_pct` integer DEFAULT 12 NOT NULL,
	`scheduled_buffer_min_idr` integer DEFAULT 4000 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `event_themes` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`badge` text,
	`insert_image` text NOT NULL,
	`scene_image` text NOT NULL,
	`ribbon_primary` text NOT NULL,
	`ribbon_accent` text NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `finance_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_type` text NOT NULL,
	`direction` text NOT NULL,
	`amount_idr` integer NOT NULL,
	`reference_type` text,
	`reference_id` text,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mold_profiles` (
	`shape` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`cavities_per_mold` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_item_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`order_item_id` text NOT NULL,
	`slot_index` integer,
	`sku_id` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	`unit_cost_at_sale_idr` integer NOT NULL,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`order_source` text NOT NULL,
	`catalog_package_id` text,
	`box_template_id` text,
	`theme_id` text,
	`topper_id` text,
	`topper_text` text,
	`gift_note` text,
	`title` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	`unit_price_idr` integer NOT NULL,
	`unit_cost_at_sale_idr` integer NOT NULL,
	`design_payload_json` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_code` text NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text NOT NULL,
	`customer_email` text,
	`delivery_method` text NOT NULL,
	`delivery_area` text,
	`delivery_lat` real,
	`delivery_lng` real,
	`delivery_distance_km` real,
	`delivery_address` text,
	`delivery_date` text NOT NULL,
	`delivery_time_slot` text NOT NULL,
	`delivery_base_fee_idr` integer DEFAULT 0 NOT NULL,
	`delivery_buffer_idr` integer DEFAULT 0 NOT NULL,
	`delivery_fee_idr` integer DEFAULT 0 NOT NULL,
	`subtotal_idr` integer NOT NULL,
	`total_idr` integer NOT NULL,
	`total_cogs_idr` integer DEFAULT 0 NOT NULL,
	`payment_method` text NOT NULL,
	`status` text NOT NULL,
	`expires_at` text NOT NULL,
	`paid_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_code_unique` ON `orders` (`order_code`);--> statement-breakpoint
CREATE TABLE `production_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`sku_id` text NOT NULL,
	`batch_type` text NOT NULL,
	`molds_used` integer,
	`theoretical_qty` integer NOT NULL,
	`good_qty` integer NOT NULL,
	`defect_qty` integer DEFAULT 0 NOT NULL,
	`defect_reason` text,
	`total_material_cost_idr` integer NOT NULL,
	`effective_unit_cost_idr` integer NOT NULL,
	`defect_cost_idr` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `raw_material_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`raw_material_id` text NOT NULL,
	`supplier` text NOT NULL,
	`qty_purchased` integer NOT NULL,
	`total_cost_idr` integer NOT NULL,
	`unit_cost_idr` real NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`raw_material_id`) REFERENCES `raw_materials`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `raw_materials` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`stock_qty` integer DEFAULT 0 NOT NULL,
	`reorder_level` integer DEFAULT 500 NOT NULL,
	`weighted_avg_cost` real DEFAULT 0 NOT NULL,
	`last_unit_cost` real DEFAULT 0 NOT NULL,
	`prev_unit_cost` real DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sku_recipes` (
	`id` text PRIMARY KEY NOT NULL,
	`sku_id` text NOT NULL,
	`raw_material_id` text NOT NULL,
	`qty_per_unit` real NOT NULL,
	FOREIGN KEY (`sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`raw_material_id`) REFERENCES `raw_materials`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `skus` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text,
	`name` text NOT NULL,
	`sku_type` text NOT NULL,
	`shape` text,
	`is_molded` integer DEFAULT 0 NOT NULL,
	`alcohol` integer DEFAULT 0 NOT NULL,
	`nuts` integer DEFAULT 0 NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`image_url` text,
	`on_hand` integer DEFAULT 0 NOT NULL,
	`reserved` integer DEFAULT 0 NOT NULL,
	`reorder_level` integer DEFAULT 10 NOT NULL,
	`moving_avg_cost_idr` integer DEFAULT 0 NOT NULL,
	`retail_price_idr` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`sku_id` text NOT NULL,
	`movement_type` text NOT NULL,
	`qty_delta_on_hand` integer DEFAULT 0 NOT NULL,
	`qty_delta_reserved` integer DEFAULT 0 NOT NULL,
	`unit_cost_idr` integer DEFAULT 0 NOT NULL,
	`reference_type` text,
	`reference_id` text,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `topper_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`text_value` text,
	`sku_id` text,
	`is_active` integer DEFAULT 1 NOT NULL
);
