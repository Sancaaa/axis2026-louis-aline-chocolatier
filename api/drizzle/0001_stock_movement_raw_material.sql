PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`sku_id` text,
	`raw_material_id` text,
	`movement_type` text NOT NULL,
	`qty_delta_on_hand` integer DEFAULT 0 NOT NULL,
	`qty_delta_reserved` integer DEFAULT 0 NOT NULL,
	`unit_cost_idr` integer DEFAULT 0 NOT NULL,
	`reference_type` text,
	`reference_id` text,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`sku_id`) REFERENCES `skus`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`raw_material_id`) REFERENCES `raw_materials`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_stock_movements`("id", "sku_id", "raw_material_id", "movement_type", "qty_delta_on_hand", "qty_delta_reserved", "unit_cost_idr", "reference_type", "reference_id", "note", "created_at") SELECT "id", "sku_id", NULL, "movement_type", "qty_delta_on_hand", "qty_delta_reserved", "unit_cost_idr", "reference_type", "reference_id", "note", "created_at" FROM `stock_movements`;--> statement-breakpoint
DROP TABLE `stock_movements`;--> statement-breakpoint
ALTER TABLE `__new_stock_movements` RENAME TO `stock_movements`;--> statement-breakpoint
PRAGMA foreign_keys=ON;