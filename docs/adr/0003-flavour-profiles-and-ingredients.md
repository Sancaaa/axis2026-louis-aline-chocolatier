# Separate Flavour Profiles from Raw Materials in D1

Customer-facing chocolate ingredient labels and dietary flags previously lived in a static frontend mirror (`chocolateIngredients.json` / `chocolateIngredients.ts`) disconnected from kitchen stock (`raw_materials` and `sku_recipes`). We moved **Flavour Profiles** into D1 as the single source of truth served via `/api/storefront/bootstrap`, keyed by `category:id` with a many-to-one `sku_id` link, while keeping **Raw Materials** strictly as coarse kitchen procurement buckets for FEFO lots, shelf life, and batch COGS.

## Considered Options

- **Split `raw_materials` into 40+ fine-grained culinary ingredients and derive storefront labels from recipes.** Rejected because it would force kitchen staff to track purchase lots, reorder levels, and expiry dates for minor garnishes and spices (sea salt, cinnamon, lavender petals, orange peel).
- **Create six individual Nama SKUs to match a 1:1 `sku_id` primary key.** Rejected because Nama is stocked, sold, and expiry-tracked by box (`nama-signature-box`, `nama-cognac-box`, `nama-5-flavours-box`), so a `category:id` key with a many-to-one `sku_id` preserves box inventory and order fulfillment while allowing per-flavour storefront pages.
- **Write Admin edits back to a static `chocolateIngredients.json` file.** Rejected because Cloudflare Workers serve dynamic state from D1; keeping a static JSON copy would drift from live data. Admin offers a live JSON export instead.

## Consequences

- Editing a **Flavour Profile** in `/admin/ingredients` updates the storefront immediately and syncs `skus.nuts` and `skus.alcohol` (OR-aggregated when multiple flavours share a box SKU) so the Box Customizer, Catalog filters, and Order Packing allergen sheet stay aligned.
- Raw Material management and purchase logging move from `/admin/inventory` to `/admin/ingredients`, leaving `/admin/inventory` focused on Finished Goods, Production Batches, and Stock History.
- **Recipe** (`sku_recipes`) edits apply forward-only so historical production batch COGS and finance reports remain immutable.
