# Lot-level expiry with usage-pace forecasting

Stock was tracked as one scalar per raw material and per SKU with no expiry data, so the kitchen could not see which lots would spoil before they were used. We add a Lot per purchase and per production batch (expiry date, remaining quantity), a usage-pace forecast over 3 / 7 / 14 days, and a recommendation per lot. Lots are consumed FEFO; expired lots are dead stock until written off, and the storefront and production batches exclude them. The UI is a single minimalist `/admin/expiry` page plus an Overview alert. Shelf life is stored per item with seeded defaults and can be overridden per lot; edits apply only to future lots.

## Considered Options

- No lot tracking, only a spoilage form (rejected: cannot know what expires or what will be left over).
- Forecast from confirmed orders or manual estimates (rejected: confirmed orders miss walk-in demand; manual estimates drift from reality).
- A numbered status scale with separate at-risk colour (rejected in favour of two dots plus a leftover recommendation, to keep the screen readable).
- Rebuilding the seed from lots alone and dropping static stock (rejected: would change verified inventory totals; opening lots keep them intact).
