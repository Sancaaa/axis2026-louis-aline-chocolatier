# Expiry Forecast: Data Model & Logic

Decisions from the grilling session (Q1–Q22). Terms follow `GLOSSARY.md`.

## Data model (new columns only)

| Table | New columns | Notes |
|---|---|---|
| `raw_materials` | `shelf_life_days INTEGER NULL` | 7 cream, 14 fruit jam/purée, 21 butter, 30 liqueur, 180 couverture, 180 nuts, 365 matcha/cocoa-butter/feuilletine/dried-fruit |
| `skus` | `shelf_life_days INTEGER NULL` | 21 pralines, 14 Nama, Mendiants and coins, `NULL` for packaging and toppers |
| `raw_material_purchases` | `expiry_date TEXT NULL` (YYYY-MM-DD), `remaining_qty INTEGER NOT NULL DEFAULT 0` | A purchase row is a Lot for a Raw Material. |
| `production_batches` | `expiry_date TEXT NULL`, `remaining_qty INTEGER NOT NULL DEFAULT 0` | A batch row is a Lot for a finished SKU. |

- `expiry_date = received date (WITA) + shelf_life_days`; staff may override the date on a purchase or batch. `NULL` shelf life (packaging, toppers) leaves the lot without an expiry date.
- Invariant: sum of lot `remaining_qty` equals `raw_materials.stock_qty` (purchases) and `skus.on_hand` (batches). Lot deduction happens in the same atomic batch as the stock update.
- **Opening lots (Q19 a)**: the seed keeps the existing static stock totals and creates one opening lot per raw material and per finished SKU equal to that stock (purchases row `OPENING-<id>` / production batch row `OPENING-<id>`). Expiry dates are spread relative to seed time (Q15): cream lot expired 1 day ago, butter lot expiring in 5 days, one SKU lot expiring in 5 days, one SKU lot expired 1 day ago, the rest 30 to 365 days out.
- Existing seeded purchase rows and production batch rows become lots too: purchases get `expiry_date = received + shelf life`; batches get `expiry_date = produced + shelf life`. Their `remaining_qty` is assigned from oldest to newest so that the lots of an item sum to the seeded stock; with the seed totals most historical lots are fully consumed and the opening lot holds the remainder. Purchases and batches created by the API set `remaining_qty = qtyPurchased / goodQty`.
- Packaging and topper SKUs get no shelf life and no opening lot (they never expire and are excluded from the Expiry page).
- Migration `api/drizzle/0002_lot_expiry.sql`; `seedDatabase` fills the columns; `POST /demo/reset` keeps working.

## Rules

- **Today (Q20 a)** is the WITA calendar date (UTC+8, no DST) via one shared helper `todayWita()` in `api/src/lib/wita.ts` (used by the forecast, the expiry check and the seed). The web UI reads `asOf` from the API response.
- A lot is **expired** when `expiry_date < todayWita()`; it is usable on its expiry date (Q16 b).
- **Usage pace (Q9 b)**: look at the last 14 WITA days ending today (`today - 13 .. today`). Let `q7` be quantity consumed in days 1–7 before today (today-6..today), `q8` quantity in days 8–14 (today-13..today-7). `pace = (q7 × 2 + q8) / 14`. `usageDays` = actual days of history covered (1..14, from the oldest consumption record in the window to today, inclusive), shown as "based on N days" (Q10 a).
  - Raw material quantity per batch = sum over `sku_recipes` of `round(qty_per_unit × theoretical_qty)` (the existing deduction formula, `api/src/routes/admin/inventory.ts:282-292`); batches with `batchType = supplier_restock` or no recipe lines are ignored.
  - Finished SKU quantity = `COMMIT_OUT` movements in the window.
- **Projected usage** = pace × min(horizon, days until expiry). For an expired or cleared lot it is 0.
- **Projected leftover** = max(0, lot remaining − projected usage before that lot's expiry).
- **Status dot (Q11 c)**: Fine (expiry date not passed) / Expired (`expiry_date < today` and `remaining_qty > 0`). Two states only; leftover detail is in the recommendation.
- **Recommendation (Q17 a)**: "Use first" when projected usage covers the lot (used up before expiry); "Leftover expected: X left, use in next batch or pause buying" when some remains; "Write off" for an Expired Lot.
- **FEFO consumption (Q12 a)**: a production batch deducts each raw material from lots in expiry-date order, skipping expired lots and placing lots with no expiry date last; it updates each lot's `remaining_qty` in the same batch as the stock update. If usable quantity is insufficient: 400 `Insufficient <name>: <usable> usable, <expired> expired. Write off the expired lot first.`
- **Finished goods block (Q18)**: checkout (`atomicReserveStock`), the storefront bootstrap/stock endpoints and admin `available` count only unexpired finished-goods lots as available. Admin Inventory still shows full on-hand plus an `expiredQty` amount. Payment commit (`commitReservedStock`) and cancellation restock (`restoreCommittedStock`) move finished-goods lots FEFO (oldest unexpired first; restock to newest lot).
- **Write-off (Q14)**: one action per lot, full remaining quantity by default with an optional partial quantity. Subtracts from `stock_qty` / `on_hand`, decrements the lot, logs a `SPOILAGE` movement and a `SPOILAGE_LOSS` finance entry at the lot's unit cost, and never touches quantity reserved by pending orders (clamp `on_hand` at `reserved` for SKUs; a raw lot's `remaining_qty` cannot exceed its stock). Only expired lots can be written off; writing off a lot with a due amount larger than the lot remaining returns 400.

## API (admin, Bearer token)

- `GET /api/admin/expiry?horizon=7` → per-lot rows (`kind: raw|sku`, lotId, itemId, name, unit, expiryDate, remainingQty, usagePace, usageDays, projectedUsage, projectedLeftover, status, recommendation) plus `asOf` (WITA date), `today`, `horizon`, `shelfLife` (per item defaults) and `alerts` (`expiringSoon`, `expired`). Horizon accepts 3 | 7 | 14 (default 7).
- `POST /api/admin/expiry/write-off` `{ kind, lotId, qty?, note? }` → write-off result `{ ok, wroteOffQty, remainingQty, unitCostIdr, lossIdr, movementId }`.
- `PATCH /api/admin/expiry/shelf-life` `{ kind, id, days | null }` → updates the per-item shelf life (null clears; positive integer up to 3650).
- `PATCH /api/admin/expiry/lot/:kind/:lotId` `{ expiryDate }` → override one lot's date (YYYY-MM-DD or null).
- Overview (`GET /api/admin/analytics`) `alerts` gains `expiry: { expiringSoon: number; expired: number; asOf: string }` — `expired` counts Expired Lots; `expiringSoon` counts Fine lots whose projected leftover at the horizon is > 0 (the recommendation "Leftover expected").

## UI (minimalist)

- New `/admin/expiry` page, sidebar entry "Expiry" (between Inventory and Orders): horizon selector 3 / 7 / 14; summary line (as of date, expiring soon, expired); one plain table (Item, Kind, Expires in, Remaining, Usage / day, Projected use, Leftover, Status dot, Action). Numbers in `tabular-nums`, status dots green `#3F6F4E` (Fine) / burgundy `#8A2B36` (Expired) per `DESIGN.md`. No charts.
- Per row: inline expiry-date edit, inline "Shelf life (days)" edit for the lot's item, "Write off" button on Expired Lots with a confirm and optional quantity field (defaults to the full remaining quantity).
- Overview alert strip gains one "Expiring soon" column: count of at-risk lots ("leftover expected") and Expired Lots, linking to `/admin/expiry`.
- English UI, no em dashes, integer IDR.
