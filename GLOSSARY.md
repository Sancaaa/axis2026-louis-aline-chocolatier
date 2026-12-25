# Louis-Aline Chocolatier

The kitchen's stock vocabulary: what the atelier holds, what it makes, and what spoils.

## Stock

**Raw Material**:
An ingredient the kitchen buys by weight or volume, such as Dark Couverture or Heavy Cream.
_Avoid_: Ingredient item, supply

**Lot**:
A single purchase of a **Raw Material** or a single batch of a finished **SKU**, with its own quantity and expiry date. A **Lot** starts as the full quantity received and shrinks as it is consumed or written off.
_Avoid_: Batch record, parcel

**Opening Lot**:
The first **Lot** of an item, created by the seed with the item's existing seeded stock and an expiry date set to give the demo an expired, an at-risk and safe spread. Totals are unchanged by it.
_Avoid_: Initial stock, base lot

**Expiry Date**:
The WITA calendar date through which a **Lot** is still usable; it becomes expired at 00:00 WITA the following day.
_Avoid_: Best before, kadaluarsa, expired date

**Expired Lot**:
A **Lot** past its **Expiry Date** with quantity still remaining. It is dead stock: production and sales do not consume it, and it is cleared only by a write-off.
_Avoid_: Spoiled stock, bad stock

**As-Of Date**:
Today's WITA calendar date, computed by one shared helper (`todayWita`, UTC+8, no DST). Every expiry comparison, forecast window and the UI's "Expires in" uses it.
_Avoid_: Server date, local today

## Usage & Forecast

**Usage Pace**:
The weighted daily quantity of a **Raw Material** or finished **SKU** consumed over the last 14 days, with the most recent 7 days counted double. Raw Material pace comes from production batches (recipe × theoretical quantity); finished SKU pace comes from paid-order consumption.
_Avoid_: Burn rate, average usage

**Usage Days**:
The number of days of history the **Usage Pace** is divided by (1 to 14). Shown beside the forecast as "based on N days" always, so staff know how thin the history is.
_Avoid_: Sample size

**Projected Usage**:
The **Usage Pace** × the chosen horizon (3, 7, or 14 days).
The pace is divided by the weighted days actually covered: `(qty days 1–7 × 2 + qty days 8–14) / (7 × 2 + 7)`.

**Projected Leftover**:
The quantity of a **Lot** expected to remain at its **Expiry Date**: current remaining quantity minus **Projected Usage** before expiry (zero if the lot expires after the horizon), never below zero.

**FEFO**:
First-Expired, First-Out: production and sales consume **Lots** in **Expiry Date** order and skip **Expired Lots**. Lots with no expiry date come last.
_Avoid_: FIFO, oldest first

## Decisions & Actions

**Write-Off**:
Removing the remaining quantity (or a stated part) of an **Expired Lot** from stock. It logs a `SPOILAGE` movement and a `SPOILAGE_LOSS` finance entry at the lot's unit cost, and never touches quantity reserved by pending orders.
_Avoid_: Disposal, discard

**Lot Status**:
Fine until the **Expiry Date** passes, then Expired. Leftover detail is carried by the **Projected Leftover** and its recommendation, not by the status.

**Recommendation**:
The suggested action for a **Lot**: "Use first" when projected usage covers it, "Leftover expected: use in next batch or pause buying" when it does not, and "Write off" for an **Expired Lot**.

**Shelf Life**:
The number of days from receipt to **Expiry Date** set per **Raw Material** and per finished **SKU**. It applies only to lots created after a change; each lot's **Expiry Date** may be overridden.

## Ingredients & Flavours

**Flavour Profile**:
The customer-facing ingredient card for a chocolate flavour — its display name, short description, key ingredient labels, and **Dietary Flags** — linked to a finished **SKU** (multiple flavours may share one box **SKU**, as with Nama).
_Avoid_: Ingredient item, chocolate ingredient

**Dietary Flag**:
One of the six dietary or allergen markers on a **Flavour Profile** (nuts, fruit, alcohol, dairy, gluten, coffee) used for storefront filtering and disclosure.
_Avoid_: Allergen tag, exclusion flag

**Recipe**:
The list of **Raw Materials** and per-unit quantities required to make one unit of a finished **SKU**, used for batch costing and **Usage Pace**.
_Avoid_: BOM, formula, ingredient list
