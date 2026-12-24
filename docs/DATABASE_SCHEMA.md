# Database Schema Specification — Cloudflare D1 (SQLite) + Drizzle ORM

All monetary values are stored in **integer IDR (`INTEGER`)** to eliminate floating-point drift. Timestamps use ISO-8601 UTC strings (`TEXT`) or Unix epoch milliseconds (`INTEGER`) consistently via Drizzle defaults.

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
  raw_materials ||--o{ raw_material_purchases : "restocked_by"
  raw_materials ||--o{ sku_recipes : "consumed_in"
  mold_profiles ||--o{ skus : "shapes"
  skus ||--o{ sku_recipes : "has_bom"
  skus ||--o{ production_batches : "produced_by"
  skus ||--o{ stock_movements : "audited_by"
  raw_materials ||--o{ stock_movements : "audited_by"
  box_templates ||--|| skus : "packaging_sku"
  box_templates ||--o{ catalog_packages : "used_by"
  event_themes ||--o{ catalog_packages : "styles"
  orders ||--o{ order_items : "contains"
  order_items ||--o{ order_item_slots : "praline_layout"
  orders ||--o{ finance_entries : "generates"
  raw_material_purchases ||--o{ finance_entries : "generates"
```

---

## 2. Table Definitions

### Layer 1: Raw Materials & Procurement (Fluctuating Input Costs)

#### `raw_materials`
Core kitchen ingredients whose supplier prices fluctuate.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | e.g., `rm-dark-couverture`, `rm-pistachio-paste` |
| `name` | `TEXT` | `NOT NULL` | Display name |
| `unit` | `TEXT` | `NOT NULL` | `g`, `ml`, or `pcs` |
| `stock_qty` | `INTEGER` | `NOT NULL DEFAULT 0` | Current quantity on hand |
| `reorder_level` | `INTEGER` | `NOT NULL DEFAULT 500` | Low-stock alert threshold |
| `weighted_avg_cost` | `REAL` | `NOT NULL` | Current WAC in IDR per single unit (`g`/`ml`), e.g. `420.5` IDR/g |
| `last_unit_cost` | `REAL` | `NOT NULL` | Most recent purchase unit cost (for price-delta badge) |
| `updated_at` | `TEXT` | `NOT NULL` | ISO timestamp |

#### `raw_material_purchases`
Historical log of fluctuating ingredient purchases.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | UUID / nanoid |
| `raw_material_id` | `TEXT` | `FK -> raw_materials.id` | |
| `supplier` | `TEXT` | `NOT NULL` | e.g., `Valrhona Distributor Bali` |
| `qty_purchased` | `INTEGER` | `NOT NULL` | In material's base unit (`g`/`ml`) |
| `total_cost_idr` | `INTEGER` | `NOT NULL` | Total purchase invoice (IDR) |
| `unit_cost_idr` | `REAL` | `NOT NULL` | `total_cost_idr / qty_purchased` |
| `note` | `TEXT` | | Batch / invoice note |
| `created_at` | `TEXT` | `NOT NULL` | |

---

### Mold Profiles & Layer 2: Finished Goods SKUs

#### `mold_profiles`
Defines polycarbonate mold cavity counts per praline shape (editable in Admin).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `shape` | `TEXT` | `PK` | `round`, `leaf`, `heart`, `square`, `pyramid` |
| `label` | `TEXT` | `NOT NULL` | Human label |
| `cavities_per_mold` | `INTEGER` | `NOT NULL` | Default e.g. `round: 24`, `leaf: 21`, `heart: 24`, `square: 24`, `pyramid: 21` |
| `updated_at` | `TEXT` | `NOT NULL` | |

#### `skus`
Unified Finished Goods inventory table powering Storefront availability, Customizer guards, and COGS tracking.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | e.g., `pistachio`, `passion-cinnamon`, `nama-matcha`, `mendiant-coin`, `slab-dark`, `box-p12`, `topper-birthday` |
| `code` | `TEXT` | `UNIQUE` | Single-char share code for pralines (`a`–`o`, etc.; nullable for non-pralines) |
| `name` | `TEXT` | `NOT NULL` | Display name |
| `sku_type` | `TEXT` | `NOT NULL` | `art_praline`, `passion_praline`, `mendiant`, `nama`, `slab`, `box_packaging`, `topper` |
| `shape` | `TEXT` | `FK -> mold_profiles.shape` | Nullable for non-molded items |
| `is_molded` | `INTEGER` | `NOT NULL DEFAULT 0` | `1` = uses mold batch production (variable yield/defect); `0` = yield-stable |
| `alcohol` | `INTEGER` | `NOT NULL DEFAULT 0` | Allergen flag |
| `nuts` | `INTEGER` | `NOT NULL DEFAULT 0` | Allergen flag |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Tasting notes |
| `image_url` | `TEXT` | | Optional real photo override (falls back to Konva sprite) |
| `on_hand` | `INTEGER` | `NOT NULL DEFAULT 0` | Physical inventory count |
| `reserved` | `INTEGER` | `NOT NULL DEFAULT 0` | Held by `PENDING` orders |
| `reorder_level` | `INTEGER` | `NOT NULL DEFAULT 10` | Low-stock threshold |
| `moving_avg_cost_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Dynamic Effective Unit COGS (IDR) |
| `retail_price_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Standalone selling price (for Nama/Mendiant/Slab or topper upcharge) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | |
| `updated_at` | `TEXT` | `NOT NULL` | |

> **Computed Available Stock:** `available = on_hand - reserved` (never allowed `< 0`).

#### `sku_recipes`
Lightweight Bill of Materials (BOM) linking a SKU to Layer 1 raw materials per batch/mold (or per unit for yield-stable items).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `sku_id` | `TEXT` | `FK -> skus.id` | |
| `raw_material_id` | `TEXT` | `FK -> raw_materials.id` | |
| `qty_per_unit` | `REAL` | `NOT NULL` | Grams/ml consumed per 1 theoretical praline/unit |

Recipe edits are forward-only: `PUT /api/admin/ingredients/recipes/:skuId` replaces a SKU's lines atomically, and already-recorded `production_batches` and `finance_entries` keep the costs they were written with.

#### `recipe_seed_state`
One-time backfill marker for the starter Recipes. Existence row is keyed by a fixed id, so a starter Recipe an admin deliberately clears is never silently re-seeded by a later `ensureSeeded` or Worker restart.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | Marker id, currently `starter-recipes-v1` |
| `seeded_at` | `TEXT` | `NOT NULL` | ISO timestamp of the backfill run |

---

### Flavour Profiles & Allergens (Customer-Facing Labels)

#### `flavour_profiles`
Customer-facing chocolate descriptions and the six **Dietary Flags** shown in the Flavour Guide, the Catalog filters, and the Box Customizer. One row per flavour; several flavours may point at the same box SKU (the Nama signature box carries six).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `key` | `TEXT` | `PK` | `<category>:<id>`, e.g. `nama:hazelnut` |
| `id` | `TEXT` | `NOT NULL` | Flavour slug, unique within its category |
| `sku_id` | `TEXT` | `FK -> skus.id`, nullable | Linked finished SKU; many profiles may share one |
| `category` | `TEXT` | `NOT NULL` | `art_praline`, `passion_praline`, `nama`, or `mendiant` |
| `name` | `TEXT` | `NOT NULL` | Display name |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Customer-facing tasting description; outranks the static storefront `shortNote` |
| `key_ingredients_json` | `TEXT` | `NOT NULL DEFAULT '[]'` | JSON array of ingredient strings |
| `flag_nuts` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `flag_fruit` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `flag_alcohol` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `flag_dairy` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `flag_gluten` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `flag_coffee` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean 0/1 |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Display order within the Flavour Guide |
| `updated_at` | `TEXT` | `NOT NULL` | |

> **SKU allergen aggregation.** A finished SKU's `skus.nuts` and `skus.alcohol` are the **OR** of the same flags across every Flavour Profile linked to it, so a box shared by several flavours warns about any of them. When the last profile is unlinked, both flags reset to `0` so a deleted allergen cannot linger. The rule has a single implementation in `api/src/lib/allergens.ts` (`aggregateAllergenFlags`), called by the admin profile routes via `syncSkuAllergenFlags` and by the seed path via `syncSeededSkuAllergenFlags`. Profiles are inserted with raw D1 statements during seeding, which is why the seed path must call the sync explicitly rather than relying on the admin routes.

**Seed baseline.** `ensureFlavourProfiles` seeds 34 profiles across the four categories (15 Art Praline, 8 Passion Praline, 6 Nama, 5 Mendiant). `ensureStarterRecipes` backfills 8 starter Recipes behind the `recipe_seed_state` marker: `nama-cognac-box`, `mendiant-dark-milk-box`, `mendiant-coin`, and the five coin variants. The twelve seeded raw materials carry the weighted average costs the Recipes are estimated against.

---

#### `production_batches`
Records both mold-based praline casting runs (with defects) and yield-stable restocks/batches.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | e.g., `BATCH-20261220-01` |
| `sku_id` | `TEXT` | `FK -> skus.id` | |
| `batch_type` | `TEXT` | `NOT NULL` | `molded_praline` \| `stable_production` \| `supplier_restock` |
| `molds_used` | `INTEGER` | | Nullable for non-molded items |
| `theoretical_qty` | `INTEGER` | `NOT NULL` | `molds_used * cavities_per_mold` or planned qty |
| `good_qty` | `INTEGER` | `NOT NULL` | Passed QC → added to `skus.on_hand` |
| `defect_qty` | `INTEGER` | `NOT NULL DEFAULT 0` | Rejected units |
| `defect_reason` | `TEXT` | | `cracked_shell`, `air_bubble`, `bloom`, `leaked_ganache`, `other` |
| `total_material_cost_idr` | `INTEGER` | `NOT NULL` | Auto-computed from BOM × WAC or overridden by kitchen |
| `effective_unit_cost_idr` | `INTEGER` | `NOT NULL` | `ROUND(total_material_cost_idr / good_qty)` |
| `defect_cost_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Allocated cost of rejected units for Yield Analytics |
| `note` | `TEXT` | | Operator note |
| `created_at` | `TEXT` | `NOT NULL` | |

#### `stock_movements`
Immutable audit trail for every Layer 1 raw-material purchase and Layer 2 inventory change. Each row references either `sku_id` (finished-goods movements) or `raw_material_id` (raw-material purchases).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `sku_id` | `TEXT` | `FK -> skus.id`, nullable | Set for finished-goods movements; `NULL` for raw-material purchases |
| `raw_material_id` | `TEXT` | `FK -> raw_materials.id`, nullable | Set for Layer 1 raw-material movements (`PURCHASE`); `NULL` for SKU movements |
| `movement_type` | `TEXT` | `NOT NULL` | `PURCHASE`, `PRODUCTION_IN`, `PRODUCTION_DEFECT`, `RESTOCK_IN`, `RESERVE`, `RELEASE_FAILED`, `RELEASE_EXPIRED`, `COMMIT_OUT`, `CANCEL_RESTOCK`, `SPOILAGE`, `ADJUSTMENT` |
| `qty_delta_on_hand` | `INTEGER` | `NOT NULL DEFAULT 0` | Signed change to `on_hand` (base units `g`/`ml` for `PURCHASE` rows; pieces for SKU rows) |
| `qty_delta_reserved` | `INTEGER` | `NOT NULL DEFAULT 0` | Signed change to `reserved` |
| `unit_cost_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Cost basis at time of movement (per piece for `PRODUCTION_DEFECT`, per base unit for `PURCHASE`) |
| `reference_type` | `TEXT` | | `order`, `batch`, `purchase`, `manual` |
| `reference_id` | `TEXT` | | `order_code`, `batch_id`, `purchase_id`, or the manual movement `id` |
| `note` | `TEXT` | | |
| `created_at` | `TEXT` | `NOT NULL` | |

> **`PRODUCTION_DEFECT` rows:** rejected pieces never enter `on_hand`, so a `PRODUCTION_DEFECT` row carries `qty_delta_on_hand = 0`, the per-piece defect cost in `unit_cost_idr`, and the rejected quantity plus total defect loss in `note`, with `reference_type = 'batch'` and `reference_id = batch_id`.

---

### Dynamic Box, Event & Catalog Studio

#### `box_templates`
Database-driven box layouts rendered dynamically by Konva.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | e.g., `p10`, `p12`, `p14`, `p15`, `p17`, `p20`, `p24`, or admin-created `p16-eid` |
| `name` | `TEXT` | `NOT NULL` | e.g., `12 Pralines` |
| `short_label` | `TEXT` | `NOT NULL` | e.g., `12` |
| `praline_line` | `TEXT` | `NOT NULL DEFAULT 'art'` | `art`, `passion`, `mixed` |
| `price_idr` | `INTEGER` | `NOT NULL` | Base selling price (2026 rates) |
| `width` | `INTEGER` | `NOT NULL` | Box units (e.g., `1000`) |
| `height` | `INTEGER` | `NOT NULL` | Box units (e.g., `620`) |
| `themable` | `INTEGER` | `NOT NULL DEFAULT 1` | Whether insert themes apply |
| `topper_json` | `TEXT` | | JSON `{ x, y, w, h }` or `NULL` |
| `cup_grid_json` | `TEXT` | | JSON `{ cols, rows, cell, pad }` or `NULL` |
| `slots_json` | `TEXT` | `NOT NULL` | JSON array `[{ x, y, shape, rot }]` |
| `packaging_sku_id` | `TEXT` | `FK -> skus.id` | Linked box packaging SKU in Inventory |
| `is_seasonal` | `INTEGER` | `NOT NULL DEFAULT 0` | |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | |

#### `event_themes`
Dynamic insert artwork, scene backgrounds, and ribbon palettes.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | `classic`, `love`, `birthday`, `thankyou`, `christmas`, or admin-created `eid-royale` |
| `name` | `TEXT` | `NOT NULL` | |
| `badge` | `TEXT` | | e.g., `Seasonal`, `Limited Edition`, `NULL` |
| `insert_image` | `TEXT` | `NOT NULL` | `/assets/...`, URL, or compressed data URI |
| `scene_image` | `TEXT` | `NOT NULL` | `/assets/...`, URL, or compressed data URI |
| `ribbon_primary` | `TEXT` | `NOT NULL` | Hex color |
| `ribbon_accent` | `TEXT` | `NOT NULL` | Hex color |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | |

#### `topper_presets`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | `none`, `birthday`, `love`, `thanks`, `anniversary`, `xmas`, `custom`, etc. |
| `label` | `TEXT` | `NOT NULL` | |
| `text_value` | `TEXT` | | Preset text rendered on acrylic topper |
| `sku_id` | `TEXT` | `FK -> skus.id` | Linked topper SKU (null for `none`) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | |

#### `catalog_packages`
Curated storefront products (both customizable praline boxes and standard/combo items).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | Slug, e.g., `love-box-12`, `nama-5-flavours`, `mendiant-10` |
| `name` | `TEXT` | `NOT NULL` | Clean normalized title |
| `collection` | `TEXT` | `NOT NULL` | `Art Pralines`, `Passion Pralines`, `Events`, `Mendiants`, `Nama`, `Slabs`, `Seasonal` |
| `product_kind` | `TEXT` | `NOT NULL` | `customizable_box`, `standard_product`, `combo_box` |
| `description` | `TEXT` | `NOT NULL` | |
| `price_idr` | `INTEGER` | `NOT NULL` | |
| `image_url` | `TEXT` | `NOT NULL` | Audited product photo path |
| `box_template_id` | `TEXT` | `FK -> box_templates.id` | For customizable boxes |
| `theme_id` | `TEXT` | `FK -> event_themes.id` | Default theme |
| `topper_id` | `TEXT` | `FK -> topper_presets.id` | Default topper |
| `default_slots_json` | `TEXT` | | Default praline SKU array for Buy Direct or Swap-in-Customizer |
| `fixed_components_json` | `TEXT` | | JSON `[{ skuId, qty }]` for Mendiants, Nama, Slabs, or Combo fixed items |
| `options_json` | `TEXT` | | Optional add-ons (e.g., Nama Cognac `+50000`) |
| `is_featured` | `INTEGER` | `NOT NULL DEFAULT 0` | Displayed on Landing Page |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | |

---

### Orders, Fulfillment & Finance

#### `orders`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | UUID |
| `order_code` | `TEXT` | `UNIQUE NOT NULL` | Human-readable e.g., `LA-20261221-0042` |
| `customer_name` | `TEXT` | `NOT NULL` | |
| `customer_phone` | `TEXT` | `NOT NULL` | WhatsApp number |
| `customer_email` | `TEXT` | | Optional |
| `delivery_method` | `TEXT` | `NOT NULL` | `gosend_instant`, `gosend_sameday`, `arrange_own_gosend`, `self_pickup` |
| `delivery_area` | `TEXT` | | Bali area/district label (e.g., `Seminyak`, `Canggu`, `Denpasar Selatan`) |
| `delivery_lat` | `REAL` | | Destination latitude (optional map pin / area center) |
| `delivery_lng` | `REAL` | | Destination longitude |
| `delivery_distance_km` | `REAL` | | Calculated road distance from Padangsambian atelier |
| `delivery_address` | `TEXT` | | Required for GoSend deliveries |
| `delivery_date` | `TEXT` | `NOT NULL` | Requested date (`YYYY-MM-DD`) |
| `delivery_time_slot` | `TEXT` | `NOT NULL` | Enforced within `09:00–19:00 WITA` (e.g., `11:00–13:00`) |
| `delivery_base_fee_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Pre-buffer distance/Biteship estimate |
| `delivery_buffer_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Scheduled-order surge buffer (`+10–15%` / `+Rp 3,000–5,000`) |
| `delivery_fee_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Final fee charged (`base + buffer`, or `0` for `arrange_own_gosend` / `self_pickup`) |
| `subtotal_idr` | `INTEGER` | `NOT NULL` | |
| `total_idr` | `INTEGER` | `NOT NULL` | `subtotal_idr + delivery_fee_idr` |
| `total_cogs_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Exact sum of snapshotted item COGS |
| `payment_method` | `TEXT` | `NOT NULL` | `qris`, `va_bca`, `va_mandiri`, `ewallet` |
| `status` | `TEXT` | `NOT NULL` | `PENDING`, `PAID`, `PACKING`, `READY`, `COMPLETED`, `FAILED`, `EXPIRED`, `CANCELLED` |
| `expires_at` | `TEXT` | `NOT NULL` | Reservation expiry timestamp |
| `paid_at` | `TEXT` | | |
| `created_at` | `TEXT` | `NOT NULL` | |

#### `order_items`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `order_id` | `TEXT` | `FK -> orders.id` | |
| `order_source` | `TEXT` | `NOT NULL` | `catalog_direct` \| `catalog_swapped` \| `full_custom` |
| `catalog_package_id` | `TEXT` | | Nullable |
| `box_template_id` | `TEXT` | | Nullable for non-box standard items |
| `theme_id` | `TEXT` | | |
| `topper_id` | `TEXT` | | |
| `topper_text` | `TEXT` | | |
| `gift_note` | `TEXT` | | |
| `title` | `TEXT` | `NOT NULL` | Snapshot line-item title |
| `qty` | `INTEGER` | `NOT NULL DEFAULT 1` | |
| `unit_price_idr` | `INTEGER` | `NOT NULL` | |
| `unit_cost_at_sale_idr` | `INTEGER` | `NOT NULL` | **Immutable COGS snapshot at checkout** |
| `design_payload_json` | `TEXT` | | Full box/slot JSON for Admin Visual Packing Blueprint |

#### `order_item_slots`
Normalized praline/component consumption per order item (enables fast SQL aggregation for Top Flavours & exact inventory commit/release).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `order_item_id` | `TEXT` | `FK -> order_items.id` | |
| `slot_index` | `INTEGER` | | `0..N-1` for box cavities; `NULL` for packaging/topper/fixed SKUs |
| `sku_id` | `TEXT` | `FK -> skus.id` | |
| `qty` | `INTEGER` | `NOT NULL DEFAULT 1` | |
| `unit_cost_at_sale_idr` | `INTEGER` | `NOT NULL` | Exact SKU moving avg cost snapshot |

#### `finance_entries`
Unified cashflow & P&L ledger (powers Finance tab & CSV export).
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `entry_type` | `TEXT` | `NOT NULL` | `SALES_REVENUE`, `DELIVERY_REVENUE`, `COGS`, `PROCUREMENT`, `DEFECT_LOSS`, `SPOILAGE_LOSS`, `OPERATING_EXPENSE`, `REFUND` |
| `direction` | `TEXT` | `NOT NULL` | `INFLOW` \| `OUTFLOW` \| `COST_ALLOCATION` |
| `amount_idr` | `INTEGER` | `NOT NULL` | Always positive integer |
| `reference_type` | `TEXT` | | `order`, `purchase`, `batch`, `manual` |
| `reference_id` | `TEXT` | | |
| `category` | `TEXT` | `NOT NULL` | e.g., `Product Sales`, `Raw Materials`, `Kitchen Yield Loss`, `Chiller & Utilities` |
| `description` | `TEXT` | `NOT NULL` | |
| `created_at` | `TEXT` | `NOT NULL` | |

#### `delivery_settings`
Singleton config table editable in Admin for GoSend pricing & scheduled surge buffer.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | `'default'` |
| `origin_address` | `TEXT` | `NOT NULL` | `Jl. Perumahan Gg. Buana Permai No.8 Blk 2A, Padangsambian, Denpasar Barat, Bali 80117` |
| `origin_lat` | `REAL` | `NOT NULL` | `-8.6656` |
| `origin_lng` | `REAL` | `NOT NULL` | `115.1932` |
| `open_hour_wita` | `INTEGER` | `NOT NULL DEFAULT 9` | `09:00 WITA` |
| `close_hour_wita` | `INTEGER` | `NOT NULL DEFAULT 19` | `19:00 WITA` |
| `instant_base_idr` | `INTEGER` | `NOT NULL DEFAULT 14000` | Base rate (0–4 km) |
| `instant_per_km_idr` | `INTEGER` | `NOT NULL DEFAULT 3000` | Per km beyond 4 km |
| `sameday_base_idr` | `INTEGER` | `NOT NULL DEFAULT 12000` | Base Same-Day rate |
| `sameday_per_km_idr` | `INTEGER` | `NOT NULL DEFAULT 1500` | Per km tier |
| `scheduled_buffer_pct` | `INTEGER` | `NOT NULL DEFAULT 12` | Scheduled surge buffer % (`10–15%`) |
| `scheduled_buffer_min_idr` | `INTEGER` | `NOT NULL DEFAULT 4000` | Minimum scheduled buffer (`Rp 3,000–5,000`) |
| `updated_at` | `TEXT` | `NOT NULL` | |

#### `admin_users`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PK` | |
| `email` | `TEXT` | `UNIQUE NOT NULL` | Demo: `admin@louisaline.com` |
| `name` | `TEXT` | `NOT NULL` | |
| `role` | `TEXT` | `NOT NULL DEFAULT 'owner'` | `owner` \| `kitchen` |
| `password_hash` | `TEXT` | `NOT NULL` | PBKDF2-SHA256 hash (Web Crypto API compatible on CF Workers) |
| `created_at` | `TEXT` | `NOT NULL` | |
