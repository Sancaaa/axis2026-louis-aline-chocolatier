PRAGMA foreign_keys=OFF;--> statement-breakpoint
ALTER TABLE `raw_material_purchases` ADD `expiry_date` text;--> statement-breakpoint
ALTER TABLE `raw_material_purchases` ADD `remaining_qty` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `production_batches` ADD `expiry_date` text;--> statement-breakpoint
ALTER TABLE `production_batches` ADD `remaining_qty` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `raw_materials` ADD `shelf_life_days` integer;--> statement-breakpoint
UPDATE `raw_materials` SET `shelf_life_days` = CASE `id`
	WHEN 'rm-cream' THEN 7
	WHEN 'rm-fruit-jam' THEN 14
	WHEN 'rm-butter' THEN 21
	WHEN 'rm-liqueur' THEN 30
	WHEN 'rm-dark-couv' THEN 180
	WHEN 'rm-milk-couv' THEN 180
	WHEN 'rm-white-couv' THEN 180
	WHEN 'rm-nuts' THEN 180
	WHEN 'rm-matcha' THEN 365
	WHEN 'rm-cocoa-color' THEN 365
	WHEN 'rm-feuilletine' THEN 365
	WHEN 'rm-dried-fruits' THEN 365
	ELSE NULL END;--> statement-breakpoint
ALTER TABLE `skus` ADD `shelf_life_days` integer;--> statement-breakpoint
UPDATE `skus` SET `shelf_life_days` = CASE
	WHEN `sku_type` IN ('art_praline', 'passion_praline') THEN 21
	WHEN `sku_type` IN ('nama', 'mendiant', 'mendiant_coin') THEN 14
	ELSE NULL END;--> statement-breakpoint
PRAGMA foreign_keys=ON;
