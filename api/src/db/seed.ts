import { DB, uid } from './client';
import {
  adminUsers,
  boxTemplates,
  catalogPackages,
  deliverySettings,
  eventThemes,
  financeEntries,
  flavourProfiles,
  moldProfiles,
  orderItems,
  orderItemSlots,
  orders,
  productionBatches,
  rawMaterialPurchases,
  rawMaterials,
  skuRecipes,
  skus,
  stockMovements,
  topperPresets,
} from './schema';
import { EXTRA_CHOCOLATE_RECIPE_SEED, FLAVOUR_PROFILE_SEED } from './flavourSeedData';
import { hashPassword } from '../lib/auth';
import { syncSeededSkuAllergenFlags } from '../lib/allergens';
import { calcMoldBatchCosting } from '../lib/costing';
import { RAW_SHELF_LIFE_DAYS, SKU_SHELF_LIFE_DAYS } from '../lib/lots';
import { BALI_AREAS } from '../lib/shipping';
import { addDaysToDate, todayWita, witaDate } from '../lib/wita';

/** SKU types that never expire: they get no Shelf Life, no Opening Lot and no lot expiry dates. */
const NON_EXPIRING_SKU_TYPES = new Set(['box_packaging', 'topper']);
const OPENING_SUPPLIER = 'Opening Stock';
const OPENING_NOTE = 'Opening lot';
const OPENING_SPREAD_MIN_DAYS = 30;
const OPENING_SPREAD_MAX_DAYS = 365;
/** Days from the seed day until each finished SKU's Opening Lot expires (see buildOpeningSpread). */
const SKU_EXPIRING_IN_DAYS = 5; // first praline SKU in skuRows order: pistachio
const SKU_EXPIRED_DAYS_AGO = 1; // first mendiant/nama SKU in skuRows order: mendiant-assorted-box

function skuShelfLifeDays(skuType: string): number | null {
  if (NON_EXPIRING_SKU_TYPES.has(skuType)) return null;
  return SKU_SHELF_LIFE_DAYS[skuType] ?? null;
}

/** Calendar date (WITA) of an ISO timestamp, or null when the timestamp is unparseable. */
function witaDateOf(iso: string): string | null {
  if (Number.isNaN(new Date(iso).getTime())) return null;
  return witaDate(iso);
}

function hashKey(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
}

interface OpeningSpread {
  raw: Map<string, number>;
  sku: Map<string, number>;
}

/**
 * Days from the seed day until the Opening Lot of each item expires:
 * cream -1 day, butter +5 days, one finished SKU lot +5 days, one finished SKU lot -1 day,
 * and every other Opening Lot deterministically spread across 30..365 days.
 */
function buildOpeningSpread(rawIds: string[], skuEntries: Array<{ id: string; skuType: string }>): OpeningSpread {
  const raw = new Map<string, number>();
  for (const id of rawIds) raw.set(id, -1);
  raw.set('rm-cream', -1);
  raw.set('rm-butter', 5);

  const sku = new Map<string, number>();
  for (const { id } of skuEntries) sku.set(id, -1);
  const expiringIn5 = skuEntries.find((s) => s.skuType === 'art_praline' || s.skuType === 'passion_praline');
  const expired1DayAgo = skuEntries.find(
    (s) => s.id !== expiringIn5?.id && (s.skuType === 'mendiant' || s.skuType === 'nama')
  );
  if (expiringIn5) sku.set(expiringIn5.id, SKU_EXPIRING_IN_DAYS);
  if (expired1DayAgo) sku.set(expired1DayAgo.id, -SKU_EXPIRED_DAYS_AGO);

  // Remaining items share a deterministic 30..365 day window, jittered by a hash of the item id.
  const span = OPENING_SPREAD_MAX_DAYS - OPENING_SPREAD_MIN_DAYS + 1;
  const spread = (id: string, index: number) =>
    OPENING_SPREAD_MIN_DAYS + ((Math.floor((index * span) / Math.max(1, rawIds.length)) + hashKey(id)) % span);
  let rawIndex = 0;
  for (const id of rawIds) {
    if (id === 'rm-cream' || id === 'rm-butter') continue;
    raw.set(id, spread(id, rawIndex++));
  }
  let skuIndex = 0;
  for (const { id } of skuEntries) {
    if (id === expiringIn5?.id || id === expired1DayAgo?.id) continue;
    sku.set(id, spread(id, skuIndex++));
  }
  return { raw, sku };
}

/**
 * Assigns `remainingQty` to a stock total's lots: oldest lot first, never more than the lot holds,
 * and the newest lot (the Opening Lot) takes whatever is left, clamped at zero.
 * Returns the remaining quantity for each lot index plus the leftover for the Opening Lot.
 */
function assignLotRemaining(capacities: number[], stockTotal: number): { remaining: number[]; openingRemainder: number } {
  let budget = Math.max(0, stockTotal);
  const remaining = capacities.map((cap) => {
    const take = Math.min(Math.max(0, cap), budget);
    budget -= take;
    return take;
  });
  return { remaining, openingRemainder: Math.max(0, budget) };
}

/**
 * Returns an ISO timestamp for `daysAgo` calendar days ago in WITA (UTC+8),
 * at the given hour (default 10:00 WITA = 02:00 UTC).
 * Ensures the date is never in the future by using WITA calendar-day boundaries.
 */
function daysAgoIso(daysAgo: number, hourWita = 10): string {
  const now = new Date();
  // Convert current time to WITA (UTC+8)
  const nowWita = new Date(now.getTime() + 8 * 3600_000);
  // Get WITA calendar date `daysAgo` days ago
  const targetWita = new Date(nowWita);
  targetWita.setUTCDate(targetWita.getUTCDate() - daysAgo);
  // Set to the specified WITA hour (convert to UTC)
  targetWita.setUTCHours(hourWita - 8, 0, 0, 0);
  // If the resulting UTC time is in the future, subtract one more day
  if (targetWita.getTime() > now.getTime()) {
    targetWita.setUTCDate(targetWita.getUTCDate() - 1);
  }
  return targetWita.toISOString();
}

/**
 * Returns a date string (YYYY-MM-DD) for `daysAgo` calendar days ago in WITA.
 */
function dateStrDaysAgo(daysAgo: number): string {
  const now = new Date();
  const nowWita = new Date(now.getTime() + 8 * 3600_000);
  const targetWita = new Date(nowWita);
  targetWita.setUTCDate(targetWita.getUTCDate() - daysAgo);
  return targetWita.toISOString().slice(0, 10);
}

/**
 * Returns the WITA calendar-day cutoff for a range (7d, 30d, all).
 * Cutoff is 00:00 WITA (16:00 UTC previous day) of the target date.
 */
function cutoffForRangeWita(range: string): string {
  const now = new Date();
  const nowWita = new Date(now.getTime() + 8 * 3600_000);
  if (range === '7d') {
    const target = new Date(nowWita);
    target.setUTCDate(target.getUTCDate() - 7);
    target.setUTCHours(-8, 0, 0, 0); // 00:00 WITA = 16:00 UTC previous day
    return target.toISOString();
  }
  if (range === '30d') {
    const target = new Date(nowWita);
    target.setUTCDate(target.getUTCDate() - 30);
    target.setUTCHours(-8, 0, 0, 0);
    return target.toISOString();
  }
  return '1970-01-01T00:00:00.000Z';
}

const mirrorSlots = (W: number, slots: Array<{ x: number; y: number; shape: string; rot?: number }>) => [
  ...slots.map((s) => ({ ...s, rot: s.rot || 0 })),
  ...slots.map((s) => ({ ...s, x: W - s.x, rot: -(s.rot || 0) })),
];

const quadSlots = (W: number, H: number, slots: Array<{ x: number; y: number; shape: string; rot?: number }>) => [
  ...slots.map((s) => ({ ...s, rot: s.rot || 0 })),
  ...slots.map((s) => ({ ...s, x: W - s.x, rot: -(s.rot || 0) })),
  ...slots.map((s) => ({ ...s, y: H - s.y, rot: -(s.rot || 0) })),
  ...slots.map((s) => ({ ...s, x: W - s.x, y: H - s.y, rot: s.rot || 0 })),
];

const rot180Slots = (W: number, H: number, slots: Array<{ x: number; y: number; shape: string; rot?: number }>) => [
  ...slots.map((s) => ({ ...s, rot: s.rot || 0 })),
  ...slots.map((s) => ({ ...s, x: W - s.x, y: H - s.y, rot: (s.rot || 0) + 180 })),
];

const cupGridSlots = (cols: number, rows: number, cell: number, pad = 18) =>
  Array.from({ length: cols * rows }, (_, i) => ({
    x: pad + (i % cols) * cell + cell / 2,
    y: pad + Math.floor(i / cols) * cell + cell / 2,
    shape: 'cup',
    rot: 0,
  }));

/** Cloudflare D1 limits bound SQL variables to 100 per statement; chunk inserts safely. */
async function insertChunked<T extends Record<string, unknown>>(
  db: DB,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any,
  rows: T[],
  maxRowsPerStmt: number
) {
  for (let i = 0; i < rows.length; i += maxRowsPerStmt) {
    await db.insert(table).values(rows.slice(i, i + maxRowsPerStmt));
  }
}

/** Clears all tables and repopulates a clean, realistic 21-day Bali chocolatier demo dataset. */
export async function seedDatabase(d1: D1Database, db: DB): Promise<void> {
  // Delete in FK-safe order
  await d1.batch([
    d1.prepare('DELETE FROM order_item_slots'),
    d1.prepare('DELETE FROM order_items'),
    d1.prepare('DELETE FROM orders'),
    d1.prepare('DELETE FROM finance_entries'),
    d1.prepare('DELETE FROM stock_movements'),
    d1.prepare('DELETE FROM production_batches'),
    d1.prepare('DELETE FROM raw_material_purchases'),
    d1.prepare('DELETE FROM recipe_seed_state'),
    d1.prepare('DELETE FROM sku_recipes'),
    d1.prepare('DELETE FROM flavour_profiles'),
    d1.prepare('DELETE FROM catalog_packages'),
    d1.prepare('DELETE FROM box_templates'),
    d1.prepare('DELETE FROM event_themes'),
    d1.prepare('DELETE FROM topper_presets'),
    d1.prepare('DELETE FROM skus'),
    d1.prepare('DELETE FROM mold_profiles'),
    d1.prepare('DELETE FROM raw_materials'),
    d1.prepare('DELETE FROM delivery_settings'),
    d1.prepare('DELETE FROM admin_users'),
  ]);

  const now = new Date().toISOString();
  const seedDay = todayWita(new Date(now));

  // 1. Admin Users
  const ownerHash = await hashPassword('louisaline2026');
  const kitchenHash = await hashPassword('kitchen2026');
  await db.insert(adminUsers).values([
    {
      id: 'adm-owner',
      email: 'admin@louisaline.com',
      name: 'Aline Laurent (Owner)',
      role: 'owner',
      passwordHash: ownerHash,
      createdAt: daysAgoIso(30),
    },
    {
      id: 'adm-kitchen',
      email: 'kitchen@louisaline.com',
      name: 'Made Putra (Head Chocolatier)',
      role: 'kitchen',
      passwordHash: kitchenHash,
      createdAt: daysAgoIso(30),
    },
  ]);

  // 2. Delivery Settings (Padangsambian, Denpasar Barat, Bali)
  await db.insert(deliverySettings).values({
    id: 'default',
    originAddress:
      'Jl. Perumahan Gg. Buana Permai No.8 Blk 2A, Padangsambian, Kec. Denpasar Bar., Kota Denpasar, Bali 80117',
    originLat: -8.6656,
    originLng: 115.1932,
    openHourWita: 9,
    closeHourWita: 19,
    instantBaseIdr: 14000,
    instantPerKmIdr: 3000,
    samedayBaseIdr: 12000,
    samedayPerKmIdr: 1500,
    scheduledBufferPct: 12,
    scheduledBufferMinIdr: 4000,
    updatedAt: now,
  });

  // 3. Mold Profiles (editable in Admin)
  await db.insert(moldProfiles).values([
    { shape: 'round', label: 'Round Dome Mold', cavitiesPerMold: 24, updatedAt: now },
    { shape: 'leaf', label: 'Artisan Leaf Mold', cavitiesPerMold: 21, updatedAt: now },
    { shape: 'heart', label: 'Faceted Heart Mold', cavitiesPerMold: 24, updatedAt: now },
    { shape: 'square', label: 'Ganache Square Mold', cavitiesPerMold: 24, updatedAt: now },
    { shape: 'pyramid', label: 'Mochachino Pyramid Mold', cavitiesPerMold: 21, updatedAt: now },
  ]);

  // 4. Layer 1: Raw Materials (Fluctuating Bali Artisan Ingredients)
  const rawMaterialRows = [
    { id: 'rm-dark-couv', name: 'Dark Couverture 70%', unit: 'g', stockQty: 4800, reorderLevel: 1500, weightedAvgCost: 325, lastUnitCost: 340, prevUnitCost: 305 },
    { id: 'rm-milk-couv', name: 'Milk Couverture 38%', unit: 'g', stockQty: 3900, reorderLevel: 1500, weightedAvgCost: 285, lastUnitCost: 295, prevUnitCost: 275 },
    { id: 'rm-white-couv', name: 'White Couverture 31%', unit: 'g', stockQty: 2600, reorderLevel: 1000, weightedAvgCost: 300, lastUnitCost: 310, prevUnitCost: 290 },
    { id: 'rm-butter', name: 'French Cultured Butter', unit: 'g', stockQty: 2200, reorderLevel: 800, weightedAvgCost: 215, lastUnitCost: 225, prevUnitCost: 200 },
    { id: 'rm-cream', name: 'Heavy Whipping Cream', unit: 'ml', stockQty: 3100, reorderLevel: 1000, weightedAvgCost: 98, lastUnitCost: 102, prevUnitCost: 92 },
    { id: 'rm-cocoa-color', name: 'Cocoa Butter Color (Colored Shells)', unit: 'g', stockQty: 420, reorderLevel: 150, weightedAvgCost: 1450, lastUnitCost: 1500, prevUnitCost: 1380 },
    { id: 'rm-fruit-jam', name: 'Artisan Fruit Jam & Purée (Mango/Raspberry)', unit: 'g', stockQty: 1450, reorderLevel: 500, weightedAvgCost: 270, lastUnitCost: 280, prevUnitCost: 255 },
    { id: 'rm-nuts', name: 'Roasted Nuts & Paste (Pistachio/Hazelnut/Peanut)', unit: 'g', stockQty: 1350, reorderLevel: 600, weightedAvgCost: 495, lastUnitCost: 520, prevUnitCost: 465 },
    { id: 'rm-matcha', name: 'Ceremonial Matcha Powder', unit: 'g', stockQty: 180, reorderLevel: 150, weightedAvgCost: 1280, lastUnitCost: 1350, prevUnitCost: 1200 },
    { id: 'rm-liqueur', name: 'Fine Liqueurs (Cointreau / Baileys / Rhum / Cognac)', unit: 'ml', stockQty: 950, reorderLevel: 350, weightedAvgCost: 810, lastUnitCost: 850, prevUnitCost: 770 },
    { id: 'rm-feuilletine', name: 'Feuilletine & Crispy Wafer Crunch', unit: 'g', stockQty: 1100, reorderLevel: 400, weightedAvgCost: 350, lastUnitCost: 360, prevUnitCost: 335 },
    { id: 'rm-dried-fruits', name: 'Dried Fruits, Seeds & Mendiant Toppings', unit: 'g', stockQty: 1600, reorderLevel: 500, weightedAvgCost: 330, lastUnitCost: 345, prevUnitCost: 315 },
  ];
  const rawMaterialRowsWithShelfLife = rawMaterialRows.map((r) => ({
    ...r,
    shelfLifeDays: RAW_SHELF_LIFE_DAYS[r.id] ?? null,
  }));
  await insertChunked(db, rawMaterials, rawMaterialRowsWithShelfLife.map((r) => ({ ...r, updatedAt: now })), 8);

  // 5. Layer 2: Finished Goods SKUs
  const skuRows = [
    // 15 Art Pralines (audited from 038-pralines-flavours.jpg)
    { id: 'pistachio', code: 'a', name: 'Pistachio', skuType: 'art_praline', shape: 'leaf', isMolded: 1, alcohol: 0, nuts: 1, description: 'Roasted pistachio praliné with whole nut inside a green gold-veined leaf shell.', onHand: 44, reserved: 2, reorderLevel: 12, movingAvgCostIdr: 7900 },
    { id: 'mango', code: 'b', name: 'Mango', skuType: 'art_praline', shape: 'leaf', isMolded: 1, alcohol: 0, nuts: 0, description: 'Bright tropical mango ganache in a sunset-painted leaf shell.', onHand: 36, reserved: 2, reorderLevel: 12, movingAvgCostIdr: 6400 },
    { id: 'orange-cointreau', code: 'c', name: 'Orange Cointreau', skuType: 'art_praline', shape: 'leaf', isMolded: 1, alcohol: 1, nuts: 0, description: 'Dark ganache layered with fragrant Cointreau orange liqueur.', onHand: 9, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 8200 }, // Low stock alert!
    { id: 'raspberry', code: 'd', name: 'Raspberry', skuType: 'art_praline', shape: 'leaf', isMolded: 1, alcohol: 0, nuts: 0, description: 'Tangy artisan raspberry jam over silky dark chocolate ganache.', onHand: 38, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6800 },
    { id: 'heart-feuilletine', code: 'e', name: 'Heart Feuilletine', skuType: 'art_praline', shape: 'heart', isMolded: 1, alcohol: 0, nuts: 1, description: 'Crunchy French feuilletine and hazelnut praliné in a ruby red heart.', onHand: 48, reserved: 2, reorderLevel: 15, movingAvgCostIdr: 7400 },
    { id: 'caramel-coffee', code: 'o', name: 'Caramel Coffee', skuType: 'art_praline', shape: 'heart', isMolded: 1, alcohol: 0, nuts: 0, description: 'Two-tone espresso caramel ganache in a bronze-copper gradient heart.', onHand: 34, reserved: 1, reorderLevel: 12, movingAvgCostIdr: 6900 },
    { id: 'dark-primo', code: 'f', name: 'Dark Primo', skuType: 'art_praline', shape: 'square', isMolded: 1, alcohol: 0, nuts: 0, description: 'Intense 70% dark chocolate ganache finished with a crisp white stripe.', onHand: 42, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6600 },
    { id: 'dark-valrhona', code: 'g', name: 'Dark Valrhona', skuType: 'art_praline', shape: 'square', isMolded: 1, alcohol: 1, nuts: 0, description: 'Velvety Valrhona dark ganache infused with warm liqueur and a gold stripe.', onHand: 28, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 8600 },
    { id: 'hazelnut', code: 'h', name: 'Hazelnut', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 1, description: 'Roasted Piedmont-style hazelnut praliné with crunchy caramelized bits.', onHand: 52, reserved: 2, reorderLevel: 15, movingAvgCostIdr: 7600 },
    { id: 'salted-caramel', code: 'i', name: 'Salted Caramel', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Soft Bali sea-salted butter caramel in a golden brushed dome.', onHand: 54, reserved: 2, reorderLevel: 15, movingAvgCostIdr: 6200 },
    { id: 'baileys', code: 'j', name: 'Baileys', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 1, nuts: 0, description: 'Creamy Baileys Irish cream ganache in a white & dark splashed shell.', onHand: 30, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 8100 },
    { id: 'coconut', code: 'k', name: 'Coconut', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Fragrant tropical coconut ganache in a white & milk marbled fluted dome.', onHand: 36, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6100 },
    { id: 'milky-crunchy', code: 'l', name: 'Milky Crunchy', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 1, description: 'Creamy milk chocolate folded with crisp wafer and roasted nut praliné.', onHand: 46, reserved: 1, reorderLevel: 15, movingAvgCostIdr: 6900 },
    { id: 'matcha', code: 'n', name: 'Matcha', skuType: 'art_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Ceremonial Kyoto matcha white-chocolate ganache in a glossy jade dome.', onHand: 8, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 8400 }, // Low stock alert!
    { id: 'mochachino', code: 'm', name: 'Mochachino', skuType: 'art_praline', shape: 'pyramid', isMolded: 1, alcohol: 0, nuts: 0, description: 'Aromatic roasted Bali coffee & milk chocolate pyramid.', onHand: 32, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6700 },

    // 8 Passion Pralines (audited from 039-passion-pralines-flavours.jpg)
    { id: 'passion-hazelnut', code: 'p', name: 'Dark Nutty Hazelnut', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 1, description: 'European-style dark fluted dome filled with rich roasted hazelnut praliné.', onHand: 40, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 7500 },
    { id: 'passion-coffee', code: 'q', name: 'Coffee Aromatic', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Ribbed dark cup infused with bold espresso aromatics.', onHand: 36, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6500 },
    { id: 'passion-cinnamon', code: 'r', name: 'Bitter-Sweet Cinnamon', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Spiced dark chocolate dome crowned with a crimson-gold swirl.', onHand: 34, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6700 },
    { id: 'passion-almond', code: 's', name: 'Milk Hint of Almond', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 1, description: 'Stepped spiral milk chocolate praline with toasted almond notes.', onHand: 38, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 7200 },
    { id: 'passion-caramel', code: 't', name: 'Smooth Milky Caramel', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 0, nuts: 0, description: 'Ridged milk chocolate shell enclosing silky golden caramel.', onHand: 42, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6300 },
    { id: 'passion-truffe', code: 'u', name: 'Fruity Dark Truffe', skuType: 'passion_praline', shape: 'square', isMolded: 1, alcohol: 0, nuts: 0, description: 'Single-origin fruity dark ganache square with copper shimmer.', onHand: 30, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 7100 },
    { id: 'passion-rhum-raisin', code: 'v', name: 'Rhum-Raisin Dark', skuType: 'passion_praline', shape: 'round', isMolded: 1, alcohol: 1, nuts: 0, description: 'Tall fluted dark chocolate cone with rum-macerated raisins.', onHand: 26, reserved: 0, reorderLevel: 10, movingAvgCostIdr: 8000 },
    { id: 'passion-creamy-milk', code: 'w', name: 'Rich Creamy Milk', skuType: 'passion_praline', shape: 'heart', isMolded: 1, alcohol: 0, nuts: 0, description: 'Classic European silky milk chocolate heart.', onHand: 40, reserved: 0, reorderLevel: 12, movingAvgCostIdr: 6200 },

    // Yield-Stable Artisan Products: Mendiants & Nama Chocolate
    { id: 'mendiant-assorted-box', code: null, name: 'Mendiant Assorted Coins (Box of 10)', skuType: 'mendiant', shape: null, isMolded: 0, alcohol: 0, nuts: 1, description: '10 Dark, Milk, White, Ruby & Matcha chocolate coins topped with dried fruits, nuts & seeds.', onHand: 18, reserved: 0, reorderLevel: 5, movingAvgCostIdr: 78000, retailPriceIdr: 190000 },
    { id: 'mendiant-dark-milk-box', code: null, name: 'Mendiant Dark & Milk Coins (Box of 10)', skuType: 'mendiant', shape: null, isMolded: 0, alcohol: 0, nuts: 1, description: '10 Dark & Milk chocolate coins studded with figs, candied orange, and toasted nuts.', onHand: 15, reserved: 0, reorderLevel: 5, movingAvgCostIdr: 75000, retailPriceIdr: 190000 },
    { id: 'mendiant-coin', code: null, name: 'Mendiant Chocolate Coin (Single)', skuType: 'mendiant', shape: null, isMolded: 0, alcohol: 0, nuts: 1, description: 'Individual artisan mendiant coin for mixed praline-mendiant boxes.', onHand: 96, reserved: 0, reorderLevel: 24, movingAvgCostIdr: 6800, retailPriceIdr: 0 },
    { id: 'nama-signature-box', code: null, name: 'Nama Chocolate Signature Box', skuType: 'nama', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Melt-in-your-mouth fresh ganache cubes (Raw Dark, Matcha, Salted Caramel, Hazelnut, or Coffee).', onHand: 14, reserved: 0, reorderLevel: 5, movingAvgCostIdr: 96000, retailPriceIdr: 230000 },
    { id: 'nama-cognac-box', code: null, name: 'Nama Chocolate Cognac Reserve Box', skuType: 'nama', shape: null, isMolded: 0, alcohol: 1, nuts: 0, description: 'Velvety dark chocolate Nama ganache infused with aged Cognac.', onHand: 7, reserved: 0, reorderLevel: 4, movingAvgCostIdr: 132000, retailPriceIdr: 280000 },
    { id: 'nama-5-flavours-box', code: null, name: 'Nama Box - 5 Flavours Assortment', skuType: 'nama', shape: null, isMolded: 0, alcohol: 0, nuts: 1, description: '50 fresh ganache cubes across 5 rows: Raw Dark, Caramel, Matcha, Hazelnut & Coffee.', onHand: 12, reserved: 0, reorderLevel: 4, movingAvgCostIdr: 108000, retailPriceIdr: 250000 },

    // Box Packaging SKUs
    { id: 'box-p10', code: null, name: 'Rigid Gift Box - 10 Pralines', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Louis-Aline gold-embossed box with 10-slot insert & satin ribbon.', onHand: 35, reserved: 0, reorderLevel: 10, movingAvgCostIdr: 22000 },
    { id: 'box-p12', code: null, name: 'Rigid Gift Box - 12 Pralines (Event)', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Signature 12-slot event box with center topper window & satin ribbon.', onHand: 42, reserved: 1, reorderLevel: 10, movingAvgCostIdr: 26000 },
    { id: 'box-p14', code: null, name: 'Rigid Gift Box - 14 Pralines', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Staggered 14-cavity molded tray gift box.', onHand: 22, reserved: 0, reorderLevel: 8, movingAvgCostIdr: 28000 },
    { id: 'box-p15', code: null, name: 'Rigid Gift Box - 15 Pralines', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: '3×5 rigid gift box with molded insert or black paper cups.', onHand: 30, reserved: 0, reorderLevel: 10, movingAvgCostIdr: 29000 },
    { id: 'box-p17', code: null, name: 'Rigid Gift Box - 17 Pralines (Floral Event)', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: '17-slot botanical celebration rigid box.', onHand: 18, reserved: 0, reorderLevel: 6, movingAvgCostIdr: 32000 },
    { id: 'box-p20', code: null, name: 'Rigid Gift Box - 20 Pralines (Grand Event)', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Grand 20-slot celebration box with acrylic topper window.', onHand: 28, reserved: 0, reorderLevel: 8, movingAvgCostIdr: 36000 },
    { id: 'box-p24', code: null, name: 'Rigid Gift Box - 24 Pralines (Hampers)', skuType: 'box_packaging', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Luxury 24-piece hamper box (6×4 cups or LA Flower tray).', onHand: 24, reserved: 0, reorderLevel: 8, movingAvgCostIdr: 42000 },

    // Acrylic Topper SKUs
    { id: 'topper-birthday', code: null, name: 'Gold Acrylic Topper - Happy Birthday', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Laser-cut mirror gold acrylic Happy Birthday plaque.', onHand: 32, reserved: 1, reorderLevel: 8, movingAvgCostIdr: 9500 },
    { id: 'topper-love', code: null, name: 'Gold Acrylic Topper - I Love You', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Laser-cut mirror gold acrylic I Love You plaque.', onHand: 26, reserved: 0, reorderLevel: 8, movingAvgCostIdr: 9500 },
    { id: 'topper-thanks', code: null, name: 'Gold Acrylic Topper - Thank You', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Laser-cut mirror gold acrylic Thank You plaque.', onHand: 24, reserved: 0, reorderLevel: 8, movingAvgCostIdr: 9500 },
    { id: 'topper-anniversary', code: null, name: 'Gold Acrylic Topper - Happy Anniversary', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Laser-cut mirror gold heart Happy Anniversary plaque.', onHand: 20, reserved: 0, reorderLevel: 6, movingAvgCostIdr: 10500 },
    { id: 'topper-xmas', code: null, name: 'Gold Acrylic Topper - Merry Christmas', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Laser-cut mirror gold seasonal Christmas plaque.', onHand: 22, reserved: 0, reorderLevel: 6, movingAvgCostIdr: 10500 },
    { id: 'topper-custom', code: null, name: 'Custom Engraved Acrylic Topper', skuType: 'topper', shape: null, isMolded: 0, alcohol: 0, nuts: 0, description: 'Bespoke laser-engraved mirror gold topper (up to 22 chars).', onHand: 18, reserved: 0, reorderLevel: 5, movingAvgCostIdr: 14000 },
  ];

  const skuRowsWithShelfLife = skuRows.map((s) => ({
    ...s,
    shelfLifeDays: skuShelfLifeDays(s.skuType),
  }));
  await insertChunked(
    db,
    skus,
    skuRowsWithShelfLife.map((s) => ({
      ...s,
      imageUrl: null,
      retailPriceIdr: s.retailPriceIdr ?? 0,
      isActive: 1,
      updatedAt: now,
    })),
    5
  );
  const openingSpread = buildOpeningSpread(
    rawMaterialRowsWithShelfLife.map((r) => r.id),
    skuRows.filter((s) => skuShelfLifeDays(s.skuType) != null).map((s) => ({ id: s.id, skuType: s.skuType }))
  );

  // 6. Lightweight BOM Recipes (grams/ml per theoretical unit) for 2-Layer Auto-Costing
  const recipeRows: Array<{ id: string; skuId: string; rawMaterialId: string; qtyPerUnit: number }> = [
    // Art Pralines
    { id: 'rec-01', skuId: 'pistachio', rawMaterialId: 'rm-white-couv', qtyPerUnit: 8 },
    { id: 'rec-02', skuId: 'pistachio', rawMaterialId: 'rm-nuts', qtyPerUnit: 6 },
    { id: 'rec-03', skuId: 'pistachio', rawMaterialId: 'rm-cocoa-color', qtyPerUnit: 1.2 },
    { id: 'rec-04', skuId: 'mango', rawMaterialId: 'rm-white-couv', qtyPerUnit: 8 },
    { id: 'rec-05', skuId: 'mango', rawMaterialId: 'rm-fruit-jam', qtyPerUnit: 6 },
    { id: 'rec-06', skuId: 'mango', rawMaterialId: 'rm-cocoa-color', qtyPerUnit: 1.2 },
    { id: 'rec-07', skuId: 'orange-cointreau', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 9 },
    { id: 'rec-08', skuId: 'orange-cointreau', rawMaterialId: 'rm-liqueur', qtyPerUnit: 3.5 },
    { id: 'rec-09', skuId: 'orange-cointreau', rawMaterialId: 'rm-cocoa-color', qtyPerUnit: 1 },
    { id: 'rec-10', skuId: 'raspberry', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 8 },
    { id: 'rec-11', skuId: 'raspberry', rawMaterialId: 'rm-fruit-jam', qtyPerUnit: 7 },
    { id: 'rec-12', skuId: 'raspberry', rawMaterialId: 'rm-cocoa-color', qtyPerUnit: 1 },
    { id: 'rec-13', skuId: 'heart-feuilletine', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 8 },
    { id: 'rec-14', skuId: 'heart-feuilletine', rawMaterialId: 'rm-feuilletine', qtyPerUnit: 5 },
    { id: 'rec-15', skuId: 'heart-feuilletine', rawMaterialId: 'rm-nuts', qtyPerUnit: 4 },
    { id: 'rec-16', skuId: 'caramel-coffee', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 9 },
    { id: 'rec-17', skuId: 'caramel-coffee', rawMaterialId: 'rm-butter', qtyPerUnit: 5 },
    { id: 'rec-18', skuId: 'caramel-coffee', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-19', skuId: 'dark-primo', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 12 },
    { id: 'rec-20', skuId: 'dark-primo', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-21', skuId: 'dark-valrhona', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 12 },
    { id: 'rec-22', skuId: 'dark-valrhona', rawMaterialId: 'rm-liqueur', qtyPerUnit: 3.5 },
    { id: 'rec-23', skuId: 'hazelnut', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 9 },
    { id: 'rec-24', skuId: 'hazelnut', rawMaterialId: 'rm-nuts', qtyPerUnit: 6 },
    { id: 'rec-25', skuId: 'salted-caramel', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 8 },
    { id: 'rec-26', skuId: 'salted-caramel', rawMaterialId: 'rm-butter', qtyPerUnit: 6 },
    { id: 'rec-27', skuId: 'salted-caramel', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-28', skuId: 'baileys', rawMaterialId: 'rm-white-couv', qtyPerUnit: 8 },
    { id: 'rec-29', skuId: 'baileys', rawMaterialId: 'rm-liqueur', qtyPerUnit: 4 },
    { id: 'rec-30', skuId: 'coconut', rawMaterialId: 'rm-white-couv', qtyPerUnit: 9 },
    { id: 'rec-31', skuId: 'coconut', rawMaterialId: 'rm-cream', qtyPerUnit: 7 },
    { id: 'rec-32', skuId: 'milky-crunchy', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 9 },
    { id: 'rec-33', skuId: 'milky-crunchy', rawMaterialId: 'rm-feuilletine', qtyPerUnit: 6 },
    { id: 'rec-34', skuId: 'matcha', rawMaterialId: 'rm-white-couv', qtyPerUnit: 9 },
    { id: 'rec-35', skuId: 'matcha', rawMaterialId: 'rm-matcha', qtyPerUnit: 2.5 },
    { id: 'rec-36', skuId: 'matcha', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-37', skuId: 'mochachino', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 10 },
    { id: 'rec-38', skuId: 'mochachino', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    // Passion Pralines
    { id: 'rec-39', skuId: 'passion-hazelnut', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 10 },
    { id: 'rec-40', skuId: 'passion-hazelnut', rawMaterialId: 'rm-nuts', qtyPerUnit: 6 },
    { id: 'rec-41', skuId: 'passion-coffee', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 11 },
    { id: 'rec-42', skuId: 'passion-coffee', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-43', skuId: 'passion-cinnamon', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 11 },
    { id: 'rec-44', skuId: 'passion-cinnamon', rawMaterialId: 'rm-butter', qtyPerUnit: 4 },
    { id: 'rec-45', skuId: 'passion-almond', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 10 },
    { id: 'rec-46', skuId: 'passion-almond', rawMaterialId: 'rm-nuts', qtyPerUnit: 5.5 },
    { id: 'rec-47', skuId: 'passion-caramel', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 9 },
    { id: 'rec-48', skuId: 'passion-caramel', rawMaterialId: 'rm-butter', qtyPerUnit: 5 },
    { id: 'rec-49', skuId: 'passion-truffe', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 13 },
    { id: 'rec-50', skuId: 'passion-truffe', rawMaterialId: 'rm-cream', qtyPerUnit: 6 },
    { id: 'rec-51', skuId: 'passion-rhum-raisin', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 10 },
    { id: 'rec-52', skuId: 'passion-rhum-raisin', rawMaterialId: 'rm-liqueur', qtyPerUnit: 3.5 },
    { id: 'rec-53', skuId: 'passion-creamy-milk', rawMaterialId: 'rm-milk-couv', qtyPerUnit: 12 },
    { id: 'rec-54', skuId: 'passion-creamy-milk', rawMaterialId: 'rm-cream', qtyPerUnit: 5 },
    // Yield-Stable Items (Nama & Mendiants)
    { id: 'rec-55', skuId: 'nama-signature-box', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 180 },
    { id: 'rec-56', skuId: 'nama-signature-box', rawMaterialId: 'rm-cream', qtyPerUnit: 110 },
    { id: 'rec-57', skuId: 'nama-signature-box', rawMaterialId: 'rm-butter', qtyPerUnit: 40 },
    { id: 'rec-58', skuId: 'nama-5-flavours-box', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 160 },
    { id: 'rec-59', skuId: 'nama-5-flavours-box', rawMaterialId: 'rm-cream', qtyPerUnit: 120 },
    { id: 'rec-60', skuId: 'nama-5-flavours-box', rawMaterialId: 'rm-matcha', qtyPerUnit: 12 },
    { id: 'rec-61', skuId: 'mendiant-assorted-box', rawMaterialId: 'rm-dark-couv', qtyPerUnit: 120 },
    { id: 'rec-62', skuId: 'mendiant-assorted-box', rawMaterialId: 'rm-dried-fruits', qtyPerUnit: 75 },
    { id: 'rec-63', skuId: 'mendiant-assorted-box', rawMaterialId: 'rm-nuts', qtyPerUnit: 35 },
  ];
  await insertChunked(db, skuRecipes, recipeRows, 20);

  // 7. Dynamic Event Themes & Topper Presets
  await db.insert(eventThemes).values([
    { id: 'classic', name: 'Classic Walnut', badge: null, insertImage: '/assets/inserts/classic.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#7a4a22', ribbonAccent: '#d8b25a', isActive: 1 },
    { id: 'classic-white', name: 'Classic White', badge: null, insertImage: '/assets/inserts/charcoal-matte.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#2f140d', ribbonAccent: '#c9a46b', isActive: 1 },
    { id: 'charcoal-walnut', name: 'Walnut Charcoal', badge: null, insertImage: '/assets/inserts/charcoal-matte.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#2a2320', ribbonAccent: '#d8b25a', isActive: 1 },
    { id: 'botanical-white', name: 'Botanical White', badge: 'Popular', insertImage: '/assets/inserts/botanical-leaf.jpg', sceneImage: '/assets/scenes/birthday.jpg', ribbonPrimary: '#244b34', ribbonAccent: '#d8b25a', isActive: 1 },
    { id: 'love', name: 'Love & Romance', badge: 'Popular', insertImage: '/assets/inserts/love.jpg', sceneImage: '/assets/scenes/love.jpg', ribbonPrimary: '#d46b9a', ribbonAccent: '#e2bd62', isActive: 1 },
    { id: 'birthday', name: 'Birthday Floral', badge: 'Popular', insertImage: '/assets/inserts/birthday.jpg', sceneImage: '/assets/scenes/birthday.jpg', ribbonPrimary: '#6d3f1d', ribbonAccent: '#e2bd62', isActive: 1 },
    { id: 'thankyou', name: 'Thank You Daisy', badge: null, insertImage: '/assets/inserts/thankyou.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#8a5a2b', ribbonAccent: '#e0bb55', isActive: 1 },
    { id: 'christmas-white', name: 'Christmas White', badge: 'Seasonal', insertImage: '/assets/inserts/christmas-ornaments.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#214530', ribbonAccent: '#e5c15d', isActive: 1 },
    { id: 'christmas', name: 'Christmas Royale', badge: 'Seasonal', insertImage: '/assets/inserts/christmas-royale.jpg', sceneImage: '/assets/scenes/classic.jpg', ribbonPrimary: '#8e1f26', ribbonAccent: '#e5c15d', isActive: 1 },
    { id: 'easter', name: 'Easter Garden', badge: 'Seasonal', insertImage: '/assets/inserts/easter-garden.jpg', sceneImage: '/assets/scenes/birthday.jpg', ribbonPrimary: '#4d8636', ribbonAccent: '#e7c96d', isActive: 1 },
  ]);

  await db.insert(topperPresets).values([
    { id: 'none', label: 'No topper', textValue: null, skuId: null, isActive: 1 },
    { id: 'birthday', label: 'Happy Birthday', textValue: 'Happy Birthday', skuId: 'topper-birthday', isActive: 1 },
    { id: 'love', label: 'I Love You', textValue: 'I Love You', skuId: 'topper-love', isActive: 1 },
    { id: 'thanks', label: 'Thank You', textValue: 'Thank You', skuId: 'topper-thanks', isActive: 1 },
    { id: 'anniversary', label: 'Happy Anniversary', textValue: 'Happy Anniversary', skuId: 'topper-anniversary', isActive: 1 },
    { id: 'xmas', label: 'Merry Christmas', textValue: 'Merry Christmas', skuId: 'topper-xmas', isActive: 1 },
    { id: 'custom', label: 'Custom text…', textValue: null, skuId: 'topper-custom', isActive: 1 },
  ]);

  // 8. Dynamic Box Templates (2026 audited pricing & photo-calibrated ~4px/mm geometry)
  const box10Slots = [
    ...[92, 246, 400, 554, 708].map((x, i) => ({
      x,
      y: 104,
      shape: ['round', 'leaf', 'heart', 'round', 'round'][i],
      rot: i === 1 ? -10 : 0,
    })),
    ...[92, 246, 400, 554, 708].map((x, i) => ({
      x,
      y: 292,
      shape: ['round', 'leaf', 'heart', 'round', 'round'][i],
      rot: i === 1 ? 10 : 0,
    })),
  ];

  // Matches 9.29.22 PM (1) & 9.29.23 PM (1): inward-pointing hearts framing center topper
  const box12Slots = [
    ...mirrorSlots(860, [
      { x: 96, y: 100, shape: 'round' },
      { x: 256, y: 110, shape: 'leaf', rot: -38 },
      { x: 184, y: 280, shape: 'heart', rot: -90 },
      { x: 96, y: 460, shape: 'round' },
      { x: 256, y: 450, shape: 'leaf', rot: 38 },
    ]),
    { x: 430, y: 98, shape: 'heart', rot: 0 },
    { x: 430, y: 462, shape: 'heart', rot: 180 },
  ];

  // Dense 5 + 4 + 5 assorted molded tray
  const box14Slots = [
    ...[98, 274, 450, 626, 802].map((x, i) => ({
      x,
      y: 102,
      shape: ['round', 'leaf', 'round', 'leaf', 'round'][i],
      rot: i === 1 ? -30 : i === 3 ? 30 : 0,
    })),
    ...mirrorSlots(900, [
      { x: 158, y: 280, shape: 'heart', rot: 0 },
      { x: 346, y: 280, shape: 'square', rot: 0 },
    ]),
    ...[98, 274, 450, 626, 802].map((x, i) => ({
      x,
      y: 458,
      shape: ['round', 'leaf', 'round', 'leaf', 'round'][i],
      rot: i === 1 ? 30 : i === 3 ? -30 : 0,
    })),
  ];

  // Matches catalog/004-art-pralines-box-15pcs.jpg: 3×5 molded tray
  const box15Slots = [
    ...[96, 268, 440, 612, 784].map((x, i) => ({
      x,
      y: 100,
      shape: ['round', 'leaf', 'round', 'leaf', 'round'][i],
      rot: i === 1 ? -34 : i === 3 ? 34 : 0,
    })),
    ...[96, 268, 440, 612, 784].map((x, i) => ({
      x,
      y: 280,
      shape: ['heart', 'square', 'round', 'square', 'heart'][i],
      rot: 0,
    })),
    ...[96, 268, 440, 612, 784].map((x, i) => ({
      x,
      y: 460,
      shape: ['round', 'leaf', 'round', 'leaf', 'round'][i],
      rot: i === 1 ? 34 : i === 3 ? -34 : 0,
    })),
  ];

  // Symmetrical portrait botanical celebration layout centered on x = 340
  const box17Slots = [
    ...mirrorSlots(680, [
      { x: 100, y: 104, shape: 'round' },
      { x: 100, y: 274, shape: 'leaf', rot: -34 },
      { x: 100, y: 458, shape: 'leaf', rot: -34 },
      { x: 242, y: 374, shape: 'leaf', rot: -24 },
      { x: 170, y: 616, shape: 'heart', rot: -16 },
      { x: 170, y: 760, shape: 'heart', rot: -16 },
      { x: 134, y: 896, shape: 'square', rot: 0 },
    ]),
    { x: 340, y: 552, shape: 'round', rot: 0 },
    { x: 340, y: 718, shape: 'round', rot: 0 },
    { x: 340, y: 884, shape: 'round', rot: 0 },
  ];

  // Symmetrical grand event layout (1080 x 700): mirrored 9 left + 2 center framing circular topper
  const box20Slots = [
    ...mirrorSlots(1080, [
      { x: 102, y: 102, shape: 'round' },
      { x: 268, y: 100, shape: 'heart', rot: -16 },
      { x: 96, y: 300, shape: 'leaf', rot: -14 },
      { x: 256, y: 250, shape: 'round' },
      { x: 254, y: 418, shape: 'leaf', rot: 46 },
      { x: 96, y: 526, shape: 'leaf', rot: -24 },
      { x: 238, y: 604, shape: 'leaf', rot: 78 },
      { x: 400, y: 456, shape: 'round' },
      { x: 400, y: 604, shape: 'square', rot: 0 },
    ]),
    { x: 540, y: 456, shape: 'square', rot: 0 },
    { x: 540, y: 604, shape: 'round', rot: 0 },
  ];

  // Symmetrical 4-quadrant + axial 24-piece LA Flower molded tray centered around (600, 390)
  const box24Slots = [
    ...quadSlots(1200, 780, [
      { x: 494, y: 214, shape: 'leaf', rot: -36 },
      { x: 254, y: 224, shape: 'round' },
      { x: 372, y: 90, shape: 'square', rot: 0 },
      { x: 106, y: 118, shape: 'round' },
    ]),
    { x: 410, y: 390, shape: 'leaf', rot: 90 },
    { x: 790, y: 390, shape: 'leaf', rot: -90 },
    { x: 600, y: 94, shape: 'round', rot: 0 },
    { x: 600, y: 686, shape: 'round', rot: 0 },
    { x: 248, y: 390, shape: 'pyramid', rot: 0 },
    { x: 952, y: 390, shape: 'pyramid', rot: 0 },
    { x: 98, y: 390, shape: 'heart', rot: -90 },
    { x: 1102, y: 390, shape: 'heart', rot: 90 },
  ];

  await insertChunked(db, boxTemplates, [
    { id: 'p10', name: '10 Pralines Box', shortLabel: '10', pralineLine: 'art', priceIdr: 190000, width: 800, height: 396, themable: 1, topperJson: null, cupGridJson: null, slotsJson: JSON.stringify(box10Slots), packagingSkuId: 'box-p10', isSeasonal: 0, isActive: 1, sortOrder: 1 },
    { id: 'p12', name: '12 Pralines Event Box', shortLabel: '12', pralineLine: 'art', priceIdr: 230000, width: 860, height: 560, themable: 1, topperJson: JSON.stringify({ x: 430, y: 280, w: 235, h: 175 }), cupGridJson: null, slotsJson: JSON.stringify(box12Slots), packagingSkuId: 'box-p12', isSeasonal: 0, isActive: 1, sortOrder: 2 },
    { id: 'p14', name: '14 Assorted Pralines', shortLabel: '14', pralineLine: 'art', priceIdr: 240000, width: 900, height: 560, themable: 1, topperJson: null, cupGridJson: null, slotsJson: JSON.stringify(box14Slots), packagingSkuId: 'box-p14', isSeasonal: 0, isActive: 1, sortOrder: 3 },
    { id: 'p15', name: '15 Pralines Box', shortLabel: '15', pralineLine: 'art', priceIdr: 270000, width: 880, height: 560, themable: 1, topperJson: null, cupGridJson: null, slotsJson: JSON.stringify(box15Slots), packagingSkuId: 'box-p15', isSeasonal: 0, isActive: 1, sortOrder: 4 },
    { id: 'p17', name: '17 Pralines Event Box', shortLabel: '17', pralineLine: 'art', priceIdr: 300000, width: 680, height: 1000, themable: 1, topperJson: JSON.stringify({ x: 340, y: 158, w: 280, h: 116 }), cupGridJson: null, slotsJson: JSON.stringify(box17Slots), packagingSkuId: 'box-p17', isSeasonal: 0, isActive: 1, sortOrder: 5 },
    { id: 'p20', name: '20 Pralines Grand Box', shortLabel: '20', pralineLine: 'art', priceIdr: 350000, width: 1080, height: 700, themable: 1, topperJson: JSON.stringify({ x: 540, y: 206, w: 280, h: 240 }), cupGridJson: null, slotsJson: JSON.stringify(box20Slots), packagingSkuId: 'box-p20', isSeasonal: 0, isActive: 1, sortOrder: 6 },
    { id: 'p24', name: '24 Pralines (LA Flower)', shortLabel: '24', pralineLine: 'art', priceIdr: 390000, width: 1200, height: 780, themable: 1, topperJson: null, cupGridJson: null, slotsJson: JSON.stringify(box24Slots), packagingSkuId: 'box-p24', isSeasonal: 0, isActive: 1, sortOrder: 7 },
    { id: 'passion10', name: '10 Passion Pralines (Cups)', shortLabel: 'P10', pralineLine: 'passion', priceIdr: 190000, width: 796, height: 340, themable: 0, topperJson: null, cupGridJson: JSON.stringify({ cols: 5, rows: 2, cell: 152, pad: 18 }), slotsJson: JSON.stringify(cupGridSlots(5, 2, 152, 18)), packagingSkuId: 'box-p10', isSeasonal: 0, isActive: 1, sortOrder: 8 },
    { id: 'passion15', name: '15 Passion Pralines (Cups)', shortLabel: 'P15', pralineLine: 'passion', priceIdr: 270000, width: 796, height: 492, themable: 0, topperJson: null, cupGridJson: JSON.stringify({ cols: 5, rows: 3, cell: 152, pad: 18 }), slotsJson: JSON.stringify(cupGridSlots(5, 3, 152, 18)), packagingSkuId: 'box-p15', isSeasonal: 0, isActive: 1, sortOrder: 9 },
    { id: 'passion24', name: '24 Passion Pralines (Cups)', shortLabel: 'P24', pralineLine: 'passion', priceIdr: 390000, width: 948, height: 644, themable: 0, topperJson: null, cupGridJson: JSON.stringify({ cols: 6, rows: 4, cell: 152, pad: 18 }), slotsJson: JSON.stringify(cupGridSlots(6, 4, 152, 18)), packagingSkuId: 'box-p24', isSeasonal: 0, isActive: 1, sortOrder: 10 },
  ], 5);

  // 9. Cleaned Curated Catalog Packages (from audited catalog/output - NO Slabs, deduplicated!)
  const default12Love = ['hazelnut', 'pistachio', 'heart-feuilletine', 'salted-caramel', 'raspberry', 'hazelnut', 'pistachio', 'caramel-coffee', 'salted-caramel', 'mango', 'heart-feuilletine', 'caramel-coffee'];
  const default12Birthday = ['salted-caramel', 'mango', 'heart-feuilletine', 'milky-crunchy', 'pistachio', 'hazelnut', 'raspberry', 'caramel-coffee', 'coconut', 'pistachio', 'heart-feuilletine', 'caramel-coffee'];
  const default10Art = ['hazelnut', 'pistachio', 'heart-feuilletine', 'salted-caramel', 'milky-crunchy', 'coconut', 'mango', 'caramel-coffee', 'mochachino', 'baileys'];
  const default14Art = ['hazelnut', 'pistachio', 'salted-caramel', 'mango', 'milky-crunchy', 'heart-feuilletine', 'dark-primo', 'caramel-coffee', 'dark-valrhona', 'coconut', 'raspberry', 'hazelnut', 'pistachio', 'baileys'];
  const default15Art = ['hazelnut', 'pistachio', 'salted-caramel', 'mango', 'milky-crunchy', 'heart-feuilletine', 'dark-primo', 'coconut', 'dark-valrhona', 'caramel-coffee', 'mochachino', 'raspberry', 'hazelnut', 'pistachio', 'salted-caramel'];
  const default17Art = ['hazelnut', 'pistachio', 'mango', 'raspberry', 'heart-feuilletine', 'caramel-coffee', 'dark-primo', 'salted-caramel', 'pistachio', 'mango', 'raspberry', 'heart-feuilletine', 'caramel-coffee', 'dark-valrhona', 'milky-crunchy', 'matcha', 'baileys'];
  const default20Art = [
    'hazelnut', 'heart-feuilletine', 'pistachio', 'salted-caramel', 'mango', 'raspberry', 'orange-cointreau', 'milky-crunchy', 'dark-primo',
    'hazelnut', 'caramel-coffee', 'pistachio', 'salted-caramel', 'mango', 'raspberry', 'orange-cointreau', 'coconut', 'dark-valrhona',
    'dark-primo', 'baileys',
  ];
  const default24Art = [
    'pistachio', 'hazelnut', 'dark-primo', 'baileys',
    'mango', 'salted-caramel', 'dark-valrhona', 'coconut',
    'raspberry', 'milky-crunchy', 'dark-primo', 'matcha',
    'orange-cointreau', 'salted-caramel', 'dark-valrhona', 'hazelnut',
    'pistachio', 'mango', 'baileys', 'coconut', 'mochachino', 'mochachino', 'heart-feuilletine', 'caramel-coffee',
  ];
  const defaultChristmas10 = ['salted-caramel', 'mango', 'heart-feuilletine', 'milky-crunchy', 'hazelnut', 'coconut', 'raspberry', 'caramel-coffee', 'salted-caramel', 'baileys'];
  const defaultPassion10 = ['passion-hazelnut', 'passion-coffee', 'passion-cinnamon', 'passion-almond', 'passion-caramel', 'passion-truffe', 'passion-rhum-raisin', 'passion-creamy-milk', 'passion-hazelnut', 'passion-cinnamon'];
  const defaultPassion15 = [...defaultPassion10, 'passion-coffee', 'passion-almond', 'passion-caramel', 'passion-truffe', 'passion-creamy-milk'];
  const defaultPassion24 = [...defaultPassion15, 'passion-hazelnut', 'passion-coffee', 'passion-cinnamon', 'passion-almond', 'passion-caramel', 'passion-truffe', 'passion-rhum-raisin', 'passion-creamy-milk', 'passion-hazelnut'];

  await insertChunked(db, catalogPackages, [
    // Featured / Events & Special Occasions
    { id: 'love-box-12', name: '"LOVE" Box of 12 Pralines', collection: 'Events', productKind: 'customizable_box', description: 'Romantic 12-piece gift box with "I Love You" insert, gold acrylic topper, and 10 curated artisan flavours.', priceIdr: 230000, imageUrl: '/assets/Box/valentine-love-12pcs.jpg', boxTemplateId: 'p12', themeId: 'love', topperId: 'love', defaultSlotsJson: JSON.stringify(default12Love), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 1 },
    { id: 'birthday-box-12', name: '"Happy Birthday" Box of 12 Pralines', collection: 'Events', productKind: 'customizable_box', description: 'Signature 12-piece birthday box finished with a mirror gold Happy Birthday acrylic topper.', priceIdr: 230000, imageUrl: '/assets/Box/happy-birthday-12pcs-black.jpg', boxTemplateId: 'p12', themeId: 'classic-white', topperId: 'birthday', defaultSlotsJson: JSON.stringify(default12Birthday), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 2 },
    { id: 'birthday-botanical-12', name: 'Botanical Birthday 12 Pralines Box', collection: 'Events', productKind: 'customizable_box', description: 'White presentation box with botanical leaf insert, gold topper, and 12 handcrafted pralines.', priceIdr: 230000, imageUrl: '/assets/Box/happy-birthday-12pcs-botanical.jpg', boxTemplateId: 'p12', themeId: 'botanical-white', topperId: 'birthday', defaultSlotsJson: JSON.stringify(default12Birthday), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 3 },
    { id: 'thank-you-box-12', name: '"Thank You" Box of 12 Pralines', collection: 'Events', productKind: 'customizable_box', description: 'Warm gratitude gift box featuring 12 distinct artisan praline flavours and a Thank You topper.', priceIdr: 230000, imageUrl: '/assets/Box/thank-you-12pcs.jpg', boxTemplateId: 'p12', themeId: 'thankyou', topperId: 'thanks', defaultSlotsJson: JSON.stringify(default12Birthday), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 4 },
    { id: 'birthday-box-17', name: '"Happy Birthday" Floral Box of 17', collection: 'Events', productKind: 'customizable_box', description: 'Generous 17-piece floral birthday presentation featuring 12 vibrant praline flavours.', priceIdr: 300000, imageUrl: '/assets/Box/happy-birthday-17pcs.jpg', boxTemplateId: 'p17', themeId: 'birthday', topperId: 'none', defaultSlotsJson: JSON.stringify(default17Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 5 },
    { id: 'anniversary-box-20', name: '"Happy Anniversary" Grand Box of 20', collection: 'Events', productKind: 'customizable_box', description: '20 luxury art pralines framed around a heart-shaped gold Happy Anniversary acrylic topper.', priceIdr: 350000, imageUrl: '/assets/Box/happy-anniversary-20pcs.jpg', boxTemplateId: 'p20', themeId: 'charcoal-walnut', topperId: 'anniversary', defaultSlotsJson: JSON.stringify(default20Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 6 },
    { id: 'birthday-box-20', name: '"Happy Birthday" Grand Box of 20', collection: 'Events', productKind: 'customizable_box', description: '20 hand-painted pralines across 12 flavours with a round gold Happy Birthday centerpiece.', priceIdr: 350000, imageUrl: '/assets/Box/happy-birthday-20pcs.jpg', boxTemplateId: 'p20', themeId: 'charcoal-walnut', topperId: 'birthday', defaultSlotsJson: JSON.stringify(default20Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 7 },
    { id: 'thank-you-box-20', name: '"Thank You" Grand Box of 20', collection: 'Events', productKind: 'customizable_box', description: 'Corporate or personal appreciation box with 20 assorted artisan pralines.', priceIdr: 350000, imageUrl: '/assets/Box/thank-you-20pcs.jpg', boxTemplateId: 'p20', themeId: 'thankyou', topperId: 'thanks', defaultSlotsJson: JSON.stringify(default20Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 8 },
    { id: 'love-box-20', name: '"LOVE" Grand Box of 20 Pralines', collection: 'Seasonal', productKind: 'customizable_box', description: 'Valentine signature edition with 20 hand-painted pralines in a vibrant heart arrangement.', priceIdr: 350000, imageUrl: '/assets/Box/valentine-love-20pcs.jpg', boxTemplateId: 'p20', themeId: 'love', topperId: 'love', defaultSlotsJson: JSON.stringify(default20Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 9 },

    // Art Pralines Collection
    { id: 'art-classic-10', name: 'Art Pralines Classic Box (10 pcs)', collection: 'Art Pralines', productKind: 'customizable_box', description: '10 hand-painted artisan pralines featuring our signature Bali-crafted ganaches and pralinés.', priceIdr: 190000, imageUrl: '/assets/Box/art-pralines-10pcs-classic.jpg', boxTemplateId: 'p10', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(default10Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 10 },
    { id: 'art-assorted-14', name: 'Assorted Art Pralines Box (14 pcs)', collection: 'Art Pralines', productKind: 'customizable_box', description: 'Staggered 14-cavity presentation box curated across fruity, nutty, and dark ganache notes.', priceIdr: 240000, imageUrl: '/assets/Box/art-pralines-14pcs-assorted.jpg', boxTemplateId: 'p14', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(default14Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 11 },
    { id: 'art-box-15', name: 'Art Pralines Collection (15 pcs)', collection: 'Art Pralines', productKind: 'customizable_box', description: '15 mixed artisan pralines in a 3×5 molded tray - enjoy our chef selection or swap your favourites.', priceIdr: 270000, imageUrl: '/assets/Box/art-pralines-15pcs.jpg', boxTemplateId: 'p15', themeId: 'classic-white', topperId: 'none', defaultSlotsJson: JSON.stringify(default15Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 12 },
    { id: 'art-flower-24', name: 'Signature LA Flower Box (24 pcs)', collection: 'Art Pralines', productKind: 'customizable_box', description: 'Our flagship 24-piece floral presentation box - ideal for executive gifting or celebrations.', priceIdr: 390000, imageUrl: '/assets/Box/art-pralines-24pcs-flower.jpg', boxTemplateId: 'p24', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(default24Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 13 },

    // Passion Pralines Collection (Deduplicated; 10pc normalized to IDR 190,000)
    { id: 'passion-box-10', name: 'Passion Chocolates Box (10 pcs)', collection: 'Passion Pralines', productKind: 'customizable_box', description: 'European-style rich dark and milk pralines across 8 intense chocolate flavours.', priceIdr: 190000, imageUrl: '/assets/Box/passion-pralines-10pcs.jpg', boxTemplateId: 'passion10', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(defaultPassion10), fixedComponentsJson: null, optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 14 },
    { id: 'passion-box-15', name: 'Passion Chocolates Box (15 pcs)', collection: 'Passion Pralines', productKind: 'customizable_box', description: '15 European-style Belgian pralines crafted for strong dark & roasted-nut chocolate lovers.', priceIdr: 270000, imageUrl: '/assets/Box/passion-pralines-15pcs.jpg', boxTemplateId: 'passion15', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(defaultPassion15), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 15 },
    { id: 'passion-box-24', name: 'Passion Chocolate Collection (24 pcs)', collection: 'Passion Pralines', productKind: 'customizable_box', description: 'Grand 24-piece European praline hamper in black paper cups - dark, cinnamon, rhum-raisin, almond & hazelnut.', priceIdr: 390000, imageUrl: '/assets/Box/passion-pralines-24pcs.jpg', boxTemplateId: 'passion24', themeId: 'classic', topperId: 'none', defaultSlotsJson: JSON.stringify(defaultPassion24), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 16 },

    // Mendiants (Yield-Stable)
    { id: 'mendiant-assorted-10', name: 'Mendiant Assorted Coins (10 pcs)', collection: 'Mendiants', productKind: 'standard_product', description: '10 Dark, Milk, White, Ruby & Matcha chocolate medallions generously topped with dried fruits, nuts & seeds.', priceIdr: 190000, imageUrl: '/assets/Box/mendiant-10pcs-assorted.jpg', boxTemplateId: null, themeId: null, topperId: null, defaultSlotsJson: null, fixedComponentsJson: JSON.stringify([{ skuId: 'mendiant-assorted-box', qty: 1 }]), optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 17 },
    { id: 'mendiant-dark-milk-10', name: 'Mendiants Dark & Milk Coins (10 pcs)', collection: 'Mendiants', productKind: 'standard_product', description: '10 rich Dark & Milk chocolate coins adorned with dried figs, candied orange peel & roasted nuts.', priceIdr: 190000, imageUrl: '/assets/Box/mendiant-10pcs-dark-and-milk.jpg', boxTemplateId: null, themeId: null, topperId: null, defaultSlotsJson: null, fixedComponentsJson: JSON.stringify([{ skuId: 'mendiant-dark-milk-box', qty: 1 }]), optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 18 },

    // Nama Chocolate (Yield-Stable, with Flavour & +50k Cognac Option)
    { id: 'nama-signature', name: 'Nama Chocolate Signature Box', collection: 'Nama', productKind: 'standard_product', description: 'Velvety melt-in-your-mouth fresh ganache cubes. Choose Raw Dark, Hazelnut, Salted Caramel, Coffee, Matcha, or Cognac Reserve (+Rp 50,000).', priceIdr: 230000, imageUrl: '/assets/Box/nama-signature.jpg', boxTemplateId: null, themeId: null, topperId: null, defaultSlotsJson: null, fixedComponentsJson: JSON.stringify([{ skuId: 'nama-signature-box', qty: 1 }]), optionsJson: JSON.stringify([
      { id: 'raw-dark', label: 'Raw Dark 70%', upchargeIdr: 0, skuId: 'nama-signature-box' },
      { id: 'matcha', label: 'Ceremonial Matcha', upchargeIdr: 0, skuId: 'nama-signature-box' },
      { id: 'salted-caramel', label: 'Salted Caramel', upchargeIdr: 0, skuId: 'nama-signature-box' },
      { id: 'hazelnut', label: 'Hazelnut Praliné', upchargeIdr: 0, skuId: 'nama-signature-box' },
      { id: 'coffee', label: 'Bali Coffee', upchargeIdr: 0, skuId: 'nama-signature-box' },
      { id: 'cognac', label: 'Aged Cognac Reserve (Alcohol)', upchargeIdr: 50000, skuId: 'nama-cognac-box' },
    ]), isFeatured: 1, isActive: 1, sortOrder: 19 },
    { id: 'nama-5-flavours', name: 'Nama Chocolate - 5 Flavours Box', collection: 'Nama', productKind: 'standard_product', description: '50 fresh ganache cubes spanning Raw Dark, Salted Caramel, Ceremonial Matcha, Hazelnut & Coffee.', priceIdr: 250000, imageUrl: '/assets/Box/nama-5-flavours.jpg', boxTemplateId: null, themeId: null, topperId: null, defaultSlotsJson: null, fixedComponentsJson: JSON.stringify([{ skuId: 'nama-5-flavours-box', qty: 1 }]), optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 20 },

    // Mix & Combo (#14)
    { id: 'mixed-pralines-mendiants', name: 'Mixed Pralines & Mendiants Hamper (24 pcs)', collection: 'Mix & Combo', productKind: 'combo_box', description: 'Best of both worlds: 16 assorted handcrafted chocolate pralines paired with 8 artisan Mendiant chocolate coins.', priceIdr: 390000, imageUrl: '/assets/Box/mixed-pralines-and-mendiants-24pcs.jpg', boxTemplateId: null, themeId: null, topperId: null, defaultSlotsJson: null, fixedComponentsJson: JSON.stringify([
      { skuId: 'box-p24', qty: 1 },
      { skuId: 'mendiant-coin', qty: 8 },
      { skuId: 'hazelnut', qty: 3 },
      { skuId: 'pistachio', qty: 3 },
      { skuId: 'salted-caramel', qty: 3 },
      { skuId: 'heart-feuilletine', qty: 3 },
      { skuId: 'dark-primo', qty: 2 },
      { skuId: 'mango', qty: 2 },
    ]), optionsJson: null, isFeatured: 1, isActive: 1, sortOrder: 21 },

    // Seasonal Limited Editions (Christmas & Easter)
    { id: 'christmas-bonbons-10', name: 'Christmas Bonbons Box (10 pcs)', collection: 'Seasonal', productKind: 'customizable_box', description: 'Festive 10-bonbon collection across 5 holiday flavours: Strawberry Mango, Matcha, Milky Crunchy, Caramel & White Raspberry.', priceIdr: 190000, imageUrl: '/assets/Box/christmas-bonbons-10pcs.jpg', boxTemplateId: 'p10', themeId: 'christmas', topperId: 'none', defaultSlotsJson: JSON.stringify(defaultChristmas10), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 22 },
    { id: 'christmas-tree-12', name: 'Christmas Tree Box (12 Art Pralines)', collection: 'Seasonal', productKind: 'customizable_box', description: 'Holiday 12-piece Christmas tree presentation filled with festive painted pralines.', priceIdr: 240000, imageUrl: '/assets/Box/christmas-tree-ornaments-12pcs.jpg', boxTemplateId: 'p12', themeId: 'christmas-white', topperId: 'xmas', defaultSlotsJson: JSON.stringify(default12Birthday), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 23 },
    { id: 'christmas-box-20', name: 'Christmas Tree Grand Box (20 pcs)', collection: 'Seasonal', productKind: 'customizable_box', description: '20 assorted artisan pralines arranged in a festive Christmas tree silhouette.', priceIdr: 350000, imageUrl: '/assets/Box/christmas-tree-20pcs.jpg', boxTemplateId: 'p20', themeId: 'christmas', topperId: 'xmas', defaultSlotsJson: JSON.stringify(default20Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 24 },
    { id: 'christmas-flower-24', name: 'Christmas Flower Hamper (24 pcs)', collection: 'Seasonal', productKind: 'customizable_box', description: '24 handcrafted pralines in our signature floral tray dressed in a red die-cut Christmas sleeve.', priceIdr: 390000, imageUrl: '/assets/Box/christmas-flower-24pcs-red-cover.jpg', boxTemplateId: 'p24', themeId: 'christmas', topperId: 'none', defaultSlotsJson: JSON.stringify(default24Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 25 },
    { id: 'easter-box-24', name: 'Easter Garden Hamper (24 pcs)', collection: 'Seasonal', productKind: 'customizable_box', description: 'Spring 24-piece hamper with botanical bunny sleeve and mixed Art & Passion pralines.', priceIdr: 390000, imageUrl: '/assets/Box/easter-garden-24pcs.jpg', boxTemplateId: 'p24', themeId: 'easter', topperId: 'none', defaultSlotsJson: JSON.stringify(default24Art), fixedComponentsJson: null, optionsJson: null, isFeatured: 0, isActive: 1, sortOrder: 26 },
  ], 5);

  // 10. Historical Layer 1 Raw Material Purchases (showing fluctuating costs over 21 days)
  const purchases = [
    { id: 'pur-01', rawMaterialId: 'rm-dark-couv', supplier: 'Valrhona Bali Distributor', qtyPurchased: 3000, totalCostIdr: 915000, unitCostIdr: 305, note: 'Early Dec cocoa batch', createdAt: daysAgoIso(19, 9) },
    { id: 'pur-02', rawMaterialId: 'rm-nuts', supplier: 'Mediterania Artisan Imports', qtyPurchased: 1000, totalCostIdr: 465000, unitCostIdr: 465, note: 'Pistachio & hazelnut restock', createdAt: daysAgoIso(17, 10) },
    { id: 'pur-03', rawMaterialId: 'rm-butter', supplier: 'Bali Gourmet Dairy', qtyPurchased: 2000, totalCostIdr: 400000, unitCostIdr: 200, note: 'French butter blocks', createdAt: daysAgoIso(15, 9) },
    { id: 'pur-04', rawMaterialId: 'rm-cream', supplier: 'Bali Gourmet Dairy', qtyPurchased: 3000, totalCostIdr: 276000, unitCostIdr: 92, note: 'Whipping cream cold delivery', createdAt: daysAgoIso(14, 10) },
    { id: 'pur-05', rawMaterialId: 'rm-cocoa-color', supplier: 'ChefMaster Pastry Supply', qtyPurchased: 300, totalCostIdr: 414000, unitCostIdr: 1380, note: 'Red, jade & gold cocoa butter', createdAt: daysAgoIso(12, 11) },
    { id: 'pur-06', rawMaterialId: 'rm-dark-couv', supplier: 'Valrhona Bali Distributor', qtyPurchased: 2500, totalCostIdr: 850000, unitCostIdr: 340, note: 'Price surge +11.5% holiday cocoa demand', createdAt: daysAgoIso(6, 9) },
    { id: 'pur-07', rawMaterialId: 'rm-nuts', supplier: 'Mediterania Artisan Imports', qtyPurchased: 1000, totalCostIdr: 520000, unitCostIdr: 520, note: 'Pistachio paste price uptick +11.8%', createdAt: daysAgoIso(4, 10) },
    { id: 'pur-08', rawMaterialId: 'rm-butter', supplier: 'Bali Gourmet Dairy', qtyPurchased: 1500, totalCostIdr: 337500, unitCostIdr: 225, note: 'Holiday butter restock (+12.5%)', createdAt: daysAgoIso(3, 9) },
    { id: 'pur-09', rawMaterialId: 'rm-matcha', supplier: 'Uji Tea Indonesia', qtyPurchased: 250, totalCostIdr: 337500, unitCostIdr: 1350, note: 'Ceremonial matcha tin restock', createdAt: daysAgoIso(2, 11) },
  ];
  // Seeded purchases become lots: expiry = received date (WITA) + the item's Shelf Life,
  // and remaining quantities are assigned oldest first so the lots plus the Opening Lot sum to stock.
  type PurchaseLot = (typeof purchases)[number] & { expiryDate: string | null; remainingQty: number };
  const purchaseLots: PurchaseLot[] = purchases.map((p) => {
    const shelfLife = RAW_SHELF_LIFE_DAYS[p.rawMaterialId] ?? null;
    const receivedDate = witaDateOf(p.createdAt);
    return {
      ...p,
      expiryDate: shelfLife != null && receivedDate ? addDaysToDate(receivedDate, shelfLife) : null,
      remainingQty: 0,
    };
  });
  for (const rm of rawMaterialRowsWithShelfLife) {
    const lots = purchaseLots
      .filter((p) => p.rawMaterialId === rm.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const { remaining, openingRemainder } = assignLotRemaining(
      lots.map((l) => l.qtyPurchased),
      rm.stockQty
    );
    lots.forEach((lot, i) => {
      lot.remainingQty = remaining[i];
    });
    const openingExpiry = addDaysToDate(seedDay, openingSpread.raw.get(rm.id) ?? OPENING_SPREAD_MIN_DAYS);
    purchaseLots.push({
      id: `OPENING-${rm.id}`,
      rawMaterialId: rm.id,
      supplier: OPENING_SUPPLIER,
      qtyPurchased: rm.stockQty,
      totalCostIdr: rm.weightedAvgCost * rm.stockQty,
      unitCostIdr: rm.weightedAvgCost,
      note: OPENING_NOTE,
      expiryDate: openingExpiry,
      remainingQty: openingRemainder,
      createdAt: now,
    });
  }
  await insertChunked(db, rawMaterialPurchases, purchaseLots, 8);

  // 11. Historical Production Batches (Mold-based with realistic defects + yield-stable batches)
  const rawBatches = [
    { id: 'BATCH-01', skuId: 'pistachio', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 42, goodQty: 39, defectQty: 3, defectReason: 'cracked_shell', totalMaterialCostIdr: 308000, note: 'Leaf tip fragile on demolding', createdAt: daysAgoIso(16, 13) },
    { id: 'BATCH-02', skuId: 'heart-feuilletine', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 46, defectQty: 2, defectReason: 'air_bubble', totalMaterialCostIdr: 340000, note: 'Minor tip air pocket on 2 hearts', createdAt: daysAgoIso(14, 14) },
    { id: 'BATCH-03', skuId: 'salted-caramel', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 47, defectQty: 1, defectReason: 'leaked_ganache', totalMaterialCostIdr: 291000, note: 'Clean temper run', createdAt: daysAgoIso(12, 13) },
    { id: 'BATCH-04', skuId: 'mango', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 42, goodQty: 38, defectQty: 4, defectReason: 'cracked_shell', totalMaterialCostIdr: 243000, note: 'Thin shell on 2nd leaf mold', createdAt: daysAgoIso(10, 15) },
    { id: 'BATCH-05', skuId: 'hazelnut', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 47, defectQty: 1, defectReason: 'bloom', totalMaterialCostIdr: 357000, note: 'Smooth round dome release', createdAt: daysAgoIso(9, 13) },
    { id: 'BATCH-06', skuId: 'dark-primo', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 46, defectQty: 2, defectReason: 'bloom', totalMaterialCostIdr: 304000, note: 'Chiller humidity spike', createdAt: daysAgoIso(7, 14) },
    { id: 'BATCH-07', skuId: 'mochachino', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 42, goodQty: 39, defectQty: 3, defectReason: 'air_bubble', totalMaterialCostIdr: 261000, note: 'Pyramid peak bubbles on 3 pcs', createdAt: daysAgoIso(6, 15) },
    { id: 'BATCH-08', skuId: 'caramel-coffee', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 45, defectQty: 3, defectReason: 'leaked_ganache', totalMaterialCostIdr: 310500, note: 'Warm caramel sealing', createdAt: daysAgoIso(5, 13) },
    { id: 'BATCH-09', skuId: 'passion-hazelnut', batchType: 'molded_praline', moldsUsed: 2, theoreticalQty: 48, goodQty: 47, defectQty: 1, defectReason: 'cracked_shell', totalMaterialCostIdr: 352500, note: 'Passion European dark batch', createdAt: daysAgoIso(4, 14) },
    { id: 'BATCH-10', skuId: 'pistachio', batchType: 'molded_praline', moldsUsed: 1, theoreticalQty: 21, goodQty: 19, defectQty: 2, defectReason: 'cracked_shell', totalMaterialCostIdr: 158000, note: 'Higher pistachio paste cost reflected', createdAt: daysAgoIso(2, 13) },
    { id: 'BATCH-11', skuId: 'nama-signature-box', batchType: 'stable_production', moldsUsed: null, theoreticalQty: 12, goodQty: 12, defectQty: 0, defectReason: null, totalMaterialCostIdr: 1152000, note: 'Yield-stable ganache slab cut into 12 boxes', createdAt: daysAgoIso(5, 10) },
    { id: 'BATCH-12', skuId: 'mendiant-assorted-box', batchType: 'stable_production', moldsUsed: null, theoreticalQty: 15, goodQty: 15, defectQty: 0, defectReason: null, totalMaterialCostIdr: 1170000, note: 'Yield-stable tempered mendiant coins', createdAt: daysAgoIso(3, 11) },
  ];

  const batchInserts = rawBatches.map((b) => {
    const calc = calcMoldBatchCosting(b.totalMaterialCostIdr, b.goodQty, b.defectQty);
    return {
      ...b,
      effectiveUnitCostIdr: calc.effectiveUnitCostIdr,
      defectCostIdr: calc.defectCostIdr,
    };
  });

  // Seeded batches become lots. Expirable finished SKUs get an expiry date (produced date WITA +
  // Shelf Life), remaining_qty assigned oldest first so the lots plus the Opening Lot sum to on_hand.
  // Packaging and topper SKUs keep their rows with no expiry date, no Opening Lot and zero remaining.
  type BatchLotInsert = (typeof batchInserts)[number] & { remainingQty: number; expiryDate: string | null };
  const batchLots: BatchLotInsert[] = [];
  const skuById = new Map(skuRows.map((s) => [s.id, s]));
  for (const { id: skuId, skuType } of skuRows) {
    const shelfLife = skuShelfLifeDays(skuType);
    const isExpirable = shelfLife != null;
    const lots = batchInserts
      .filter((b) => b.skuId === skuId)
      .map((b) => {
        const producedDate = witaDateOf(b.createdAt);
        return {
          ...b,
          expiryDate: isExpirable && producedDate ? addDaysToDate(producedDate, shelfLife) : null,
          remainingQty: 0,
        };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    if (!isExpirable) {
      batchLots.push(...lots);
      continue;
    }
    const stockTotal = skuById.get(skuId)?.onHand ?? 0;
    const { remaining, openingRemainder } = assignLotRemaining(
      lots.map((l) => l.goodQty),
      stockTotal
    );
    lots.forEach((lot, i) => {
      lot.remainingQty = remaining[i];
    });
    batchLots.push(...lots);
    const openingExpiry = addDaysToDate(seedDay, openingSpread.sku.get(skuId) ?? OPENING_SPREAD_MIN_DAYS);
    const sku = skuById.get(skuId);
    const movingAvgCostIdr = sku?.movingAvgCostIdr ?? 0;
    batchLots.push({
      id: `OPENING-${skuId}`,
      skuId,
      batchType: sku?.isMolded === 1 ? 'molded_praline' : 'stable_production',
      moldsUsed: null,
      theoreticalQty: stockTotal,
      goodQty: stockTotal,
      defectQty: 0,
      defectReason: null,
      totalMaterialCostIdr: Math.round(stockTotal * movingAvgCostIdr),
      effectiveUnitCostIdr: movingAvgCostIdr,
      defectCostIdr: 0,
      note: OPENING_NOTE,
      expiryDate: openingExpiry,
      remainingQty: openingRemainder,
      createdAt: now,
    });
  }
  await insertChunked(db, productionBatches, batchLots, 6);

  // 12. Historical Orders across 20 days (Completed, Ready, Packing, Paid, Pending, Failed, Expired)
  const seedOrders: Array<{
    code: string;
    daysAgo: number;
    customerName: string;
    customerPhone: string;
    deliveryMethod: 'gosend_instant' | 'gosend_sameday' | 'arrange_own_gosend' | 'self_pickup';
    deliveryArea: string;
    distanceKm: number;
    deliveryBase: number;
    deliveryBuffer: number;
    timeSlot: string;
    paymentMethod: 'qris' | 'va_bca' | 'va_mandiri' | 'ewallet';
    status: string;
    item: {
      source: 'catalog_direct' | 'catalog_swapped' | 'full_custom';
      packageId: string | null;
      boxId: string | null;
      themeId: string | null;
      topperId: string | null;
      topperText: string | null;
      title: string;
      price: number;
      slots: Array<{ skuId: string; qty: number; cost: number }>;
    };
  }> = [
    { code: 'LA-20261202-101', daysAgo: 19, customerName: 'Clarissa Tan', customerPhone: '081234561001', deliveryMethod: 'gosend_instant', deliveryArea: 'Seminyak / Petitenget', distanceKm: 6.1, deliveryBase: 20000, deliveryBuffer: 4000, timeSlot: '11:00 to 13:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'love-box-12', boxId: 'p12', themeId: 'love', topperId: 'love', topperText: 'I Love You', title: '"LOVE" Box of 12 Pralines', price: 230000, slots: [{ skuId: 'hazelnut', qty: 4, cost: 7600 }, { skuId: 'pistachio', qty: 4, cost: 7900 }, { skuId: 'heart-feuilletine', qty: 4, cost: 7400 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-love', qty: 1, cost: 9500 }] } },
    { code: 'LA-20261204-102', daysAgo: 17, customerName: 'Daniel Wijaya', customerPhone: '081234561002', deliveryMethod: 'gosend_instant', deliveryArea: 'Canggu / Berawa / Batu Bolong', distanceKm: 8.6, deliveryBase: 28000, deliveryBuffer: 4000, timeSlot: '13:00 to 15:00 WITA', paymentMethod: 'va_bca', status: 'COMPLETED', item: { source: 'full_custom', packageId: null, boxId: 'p20', themeId: 'birthday', topperId: 'custom', topperText: 'Happy 30th Maya!', title: 'Custom 20 Pralines Grand Box', price: 350000, slots: [{ skuId: 'salted-caramel', qty: 6, cost: 6200 }, { skuId: 'pistachio', qty: 6, cost: 7900 }, { skuId: 'dark-valrhona', qty: 4, cost: 8600 }, { skuId: 'heart-feuilletine', qty: 4, cost: 7400 }, { skuId: 'box-p20', qty: 1, cost: 36000 }, { skuId: 'topper-custom', qty: 1, cost: 14000 }] } },
    { code: 'LA-20261205-103', daysAgo: 16, customerName: 'Elena Rossi', customerPhone: '081234561003', deliveryMethod: 'arrange_own_gosend', deliveryArea: 'Ubud Center / Sayan', distanceKm: 25.4, deliveryBase: 0, deliveryBuffer: 0, timeSlot: '15:00 to 17:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'nama-5-flavours', boxId: null, themeId: null, topperId: null, topperText: null, title: 'Nama Chocolate - 5 Flavours Box', price: 250000, slots: [{ skuId: 'nama-5-flavours-box', qty: 1, cost: 108000 }] } },
    { code: 'LA-20261207-104', daysAgo: 14, customerName: 'Budi Santoso', customerPhone: '081234561004', deliveryMethod: 'gosend_instant', deliveryArea: 'Sanur', distanceKm: 11.2, deliveryBase: 36000, deliveryBuffer: 4000, timeSlot: '09:00 to 11:00 WITA', paymentMethod: 'ewallet', status: 'FAILED', item: { source: 'catalog_direct', packageId: 'art-classic-10', boxId: 'p10', themeId: 'classic', topperId: 'none', topperText: null, title: 'Art Pralines Classic Box (10 pcs)', price: 190000, slots: [{ skuId: 'hazelnut', qty: 5, cost: 7600 }, { skuId: 'salted-caramel', qty: 5, cost: 6200 }, { skuId: 'box-p10', qty: 1, cost: 22000 }] } },
    { code: 'LA-20261208-105', daysAgo: 13, customerName: 'Sophia Lindqvist', customerPhone: '081234561005', deliveryMethod: 'gosend_instant', deliveryArea: 'Kerobokan / Umalas', distanceKm: 5.3, deliveryBase: 18000, deliveryBuffer: 4000, timeSlot: '11:00 to 13:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_swapped', packageId: 'birthday-box-12', boxId: 'p12', themeId: 'birthday', topperId: 'birthday', topperText: 'Happy Birthday', title: '"Happy Birthday" Box of 12 (Swapped)', price: 230000, slots: [{ skuId: 'matcha', qty: 4, cost: 8400 }, { skuId: 'mango', qty: 4, cost: 6400 }, { skuId: 'caramel-coffee', qty: 4, cost: 6900 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-birthday', qty: 1, cost: 9500 }] } },
    { code: 'LA-20261210-106', daysAgo: 11, customerName: 'Raka Mahendra', customerPhone: '081234561006', deliveryMethod: 'self_pickup', deliveryArea: 'Padangsambian / Denpasar Barat', distanceKm: 0, deliveryBase: 0, deliveryBuffer: 0, timeSlot: '17:00 to 19:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'mixed-pralines-mendiants', boxId: null, themeId: null, topperId: null, topperText: null, title: 'Mixed Pralines & Mendiants Hamper (24 pcs)', price: 390000, slots: [{ skuId: 'mendiant-coin', qty: 8, cost: 6800 }, { skuId: 'hazelnut', qty: 8, cost: 7600 }, { skuId: 'pistachio', qty: 8, cost: 7900 }, { skuId: 'box-p24', qty: 1, cost: 42000 }] } },
    { code: 'LA-20261211-107', daysAgo: 10, customerName: 'Nadia Kusuma', customerPhone: '081234561007', deliveryMethod: 'gosend_sameday', deliveryArea: 'Denpasar Timur (Renon / Kesiman)', distanceKm: 6.9, deliveryBase: 16000, deliveryBuffer: 3000, timeSlot: '13:00 to 15:00 WITA', paymentMethod: 'va_mandiri', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'mendiant-assorted-10', boxId: null, themeId: null, topperId: null, topperText: null, title: 'Mendiant Assorted Coins (10 pcs)', price: 190000, slots: [{ skuId: 'mendiant-assorted-box', qty: 1, cost: 78000 }] } },
    { code: 'LA-20261213-108', daysAgo: 8, customerName: 'Marcus Vance', customerPhone: '081234561008', deliveryMethod: 'gosend_instant', deliveryArea: 'Jimbaran / Kedonganan', distanceKm: 18.8, deliveryBase: 58000, deliveryBuffer: 7000, timeSlot: '15:00 to 17:00 WITA', paymentMethod: 'va_bca', status: 'COMPLETED', item: { source: 'full_custom', packageId: null, boxId: 'p24', themeId: 'classic', topperId: 'none', topperText: null, title: 'Custom 24 Pralines (Paper Cups)', price: 390000, slots: [{ skuId: 'passion-hazelnut', qty: 6, cost: 7500 }, { skuId: 'passion-rhum-raisin', qty: 6, cost: 8000 }, { skuId: 'pistachio', qty: 6, cost: 7900 }, { skuId: 'salted-caramel', qty: 6, cost: 6200 }, { skuId: 'box-p24', qty: 1, cost: 42000 }] } },
    { code: 'LA-20261214-109', daysAgo: 7, customerName: 'Putri Ayu', customerPhone: '081234561009', deliveryMethod: 'gosend_instant', deliveryArea: 'Denpasar Selatan (Sesetan / Panjer)', distanceKm: 6.4, deliveryBase: 21000, deliveryBuffer: 4000, timeSlot: '11:00 to 13:00 WITA', paymentMethod: 'ewallet', status: 'EXPIRED', item: { source: 'catalog_direct', packageId: 'passion-box-10', boxId: 'passion10', themeId: 'classic', topperId: 'none', topperText: null, title: 'Passion Chocolates Box (10 pcs)', price: 190000, slots: [{ skuId: 'passion-hazelnut', qty: 5, cost: 7500 }, { skuId: 'passion-cinnamon', qty: 5, cost: 6700 }, { skuId: 'box-p10', qty: 1, cost: 22000 }] } },
    { code: 'LA-20261215-110', daysAgo: 6, customerName: 'Jessica Halim', customerPhone: '081234561010', deliveryMethod: 'gosend_instant', deliveryArea: 'Seminyak / Petitenget', distanceKm: 6.1, deliveryBase: 20000, deliveryBuffer: 4000, timeSlot: '13:00 to 15:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_swapped', packageId: 'anniversary-box-20', boxId: 'p20', themeId: 'love', topperId: 'anniversary', topperText: 'Happy Anniversary', title: '"Happy Anniversary" Grand Box of 20 (Swapped)', price: 350000, slots: [{ skuId: 'heart-feuilletine', qty: 6, cost: 7400 }, { skuId: 'pistachio', qty: 6, cost: 7900 }, { skuId: 'orange-cointreau', qty: 4, cost: 8200 }, { skuId: 'salted-caramel', qty: 4, cost: 6200 }, { skuId: 'box-p20', qty: 1, cost: 36000 }, { skuId: 'topper-anniversary', qty: 1, cost: 10500 }] } },
    { code: 'LA-20261217-111', daysAgo: 4, customerName: 'Kevin Pratama', customerPhone: '081234561011', deliveryMethod: 'gosend_instant', deliveryArea: 'Canggu / Berawa / Batu Bolong', distanceKm: 8.6, deliveryBase: 28000, deliveryBuffer: 4000, timeSlot: '09:00 to 11:00 WITA', paymentMethod: 'qris', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'nama-signature', boxId: null, themeId: null, topperId: null, topperText: null, title: 'Nama Chocolate Signature Box - Aged Cognac Reserve', price: 280000, slots: [{ skuId: 'nama-cognac-box', qty: 1, cost: 132000 }] } },
    { code: 'LA-20261218-112', daysAgo: 3, customerName: 'Hannah Meyer', customerPhone: '081234561012', deliveryMethod: 'gosend_instant', deliveryArea: 'Nusa Dua / Benoa', distanceKm: 20.9, deliveryBase: 65000, deliveryBuffer: 8000, timeSlot: '11:00 to 13:00 WITA', paymentMethod: 'va_bca', status: 'COMPLETED', item: { source: 'catalog_direct', packageId: 'christmas-flower-24', boxId: 'p24', themeId: 'christmas', topperId: 'none', topperText: null, title: 'Christmas Flower Hamper (24 pcs)', price: 390000, slots: [{ skuId: 'pistachio', qty: 6, cost: 7900 }, { skuId: 'hazelnut', qty: 6, cost: 7600 }, { skuId: 'raspberry', qty: 6, cost: 6800 }, { skuId: 'dark-primo', qty: 6, cost: 6600 }, { skuId: 'box-p24', qty: 1, cost: 42000 }] } },
    { code: 'LA-20261219-113', daysAgo: 2, customerName: 'Dewi Anggraini', customerPhone: '081234561013', deliveryMethod: 'arrange_own_gosend', deliveryArea: 'Denpasar Utara (Gatsu / Peguyangan)', distanceKm: 5.7, deliveryBase: 0, deliveryBuffer: 0, timeSlot: '15:00 to 17:00 WITA', paymentMethod: 'qris', status: 'READY', item: { source: 'catalog_swapped', packageId: 'art-box-15', boxId: 'p15', themeId: 'classic', topperId: 'none', topperText: null, title: 'Art Pralines Collection (15 pcs, Swapped)', price: 270000, slots: [{ skuId: 'salted-caramel', qty: 5, cost: 6200 }, { skuId: 'pistachio', qty: 4, cost: 7900 }, { skuId: 'heart-feuilletine', qty: 3, cost: 7400 }, { skuId: 'dark-primo', qty: 3, cost: 6600 }, { skuId: 'box-p15', qty: 1, cost: 29000 }] } },
    { code: 'LA-20261220-114', daysAgo: 1, customerName: 'Lucas Fernandez', customerPhone: '081234561014', deliveryMethod: 'gosend_instant', deliveryArea: 'Seminyak / Petitenget', distanceKm: 6.1, deliveryBase: 20000, deliveryBuffer: 4000, timeSlot: '13:00 to 15:00 WITA', paymentMethod: 'ewallet', status: 'FAILED', item: { source: 'full_custom', packageId: null, boxId: 'p12', themeId: 'love', topperId: 'love', topperText: 'I Love You', title: 'Custom 12 Pralines Event Box', price: 230000, slots: [{ skuId: 'hazelnut', qty: 4, cost: 7600 }, { skuId: 'mango', qty: 4, cost: 6400 }, { skuId: 'heart-feuilletine', qty: 4, cost: 7400 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-love', qty: 1, cost: 9500 }] } },
    { code: 'LA-20261220-115', daysAgo: 1, customerName: 'Amanda Surya', customerPhone: '081234561015', deliveryMethod: 'gosend_instant', deliveryArea: 'Kerobokan / Umalas', distanceKm: 5.3, deliveryBase: 18000, deliveryBuffer: 4000, timeSlot: '11:00 to 13:00 WITA', paymentMethod: 'qris', status: 'PACKING', item: { source: 'full_custom', packageId: null, boxId: 'p12', themeId: 'birthday', topperId: 'birthday', topperText: 'Happy Birthday', title: 'Custom 12 Pralines Event Box', price: 230000, slots: [{ skuId: 'pistachio', qty: 4, cost: 7900 }, { skuId: 'salted-caramel', qty: 4, cost: 6200 }, { skuId: 'heart-feuilletine', qty: 4, cost: 7400 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-birthday', qty: 1, cost: 9500 }] } },
    { code: 'LA-20261221-116', daysAgo: 0, customerName: 'Michael Chen', customerPhone: '081234561016', deliveryMethod: 'gosend_instant', deliveryArea: 'Canggu / Berawa / Batu Bolong', distanceKm: 8.6, deliveryBase: 28000, deliveryBuffer: 4000, timeSlot: '15:00 to 17:00 WITA', paymentMethod: 'qris', status: 'PAID', item: { source: 'catalog_direct', packageId: 'christmas-tree-12', boxId: 'p12', themeId: 'christmas', topperId: 'xmas', topperText: 'Merry Christmas', title: 'Christmas Tree Box (12 Art Pralines)', price: 240000, slots: [{ skuId: 'hazelnut', qty: 4, cost: 7600 }, { skuId: 'pistachio', qty: 4, cost: 7900 }, { skuId: 'caramel-coffee', qty: 4, cost: 6900 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-xmas', qty: 1, cost: 10500 }] } },
    // Active PENDING order holding reserved stock (matches reserved counts in skuRows!)
    { code: 'LA-20261221-117', daysAgo: 0, customerName: 'Siti Rahmawati', customerPhone: '081234561017', deliveryMethod: 'gosend_instant', deliveryArea: 'Legian / Kuta', distanceKm: 8.5, deliveryBase: 28000, deliveryBuffer: 4000, timeSlot: '17:00 to 19:00 WITA', paymentMethod: 'va_bca', status: 'PENDING', item: { source: 'catalog_swapped', packageId: 'birthday-box-12', boxId: 'p12', themeId: 'birthday', topperId: 'birthday', topperText: 'Happy Birthday', title: '"Happy Birthday" Box of 12 (Swapped)', price: 230000, slots: [{ skuId: 'pistachio', qty: 2, cost: 7900 }, { skuId: 'mango', qty: 2, cost: 6400 }, { skuId: 'heart-feuilletine', qty: 2, cost: 7400 }, { skuId: 'caramel-coffee', qty: 1, cost: 6900 }, { skuId: 'hazelnut', qty: 2, cost: 7600 }, { skuId: 'salted-caramel', qty: 2, cost: 6200 }, { skuId: 'milky-crunchy', qty: 1, cost: 6900 }, { skuId: 'box-p12', qty: 1, cost: 26000 }, { skuId: 'topper-birthday', qty: 1, cost: 9500 }] } },
  ];

  const GIFT_NOTES_BY_CODE: Record<string, string> = {
    'LA-20261202-101': 'Happy anniversary, my love. Every piece reminds me of you.',
    'LA-20261204-102': 'Happy 30th Maya! Here is to a year as bright as Bali.',
    'LA-20261205-103': 'For Elena, with warm wishes from the atelier.',
    'LA-20261207-104': 'Enjoy a little sweetness this week.',
    'LA-20261208-105': 'Happy Birthday Sophia, enjoy every bite.',
    'LA-20261210-106': 'Terima kasih, Raka. Share it with the family.',
    'LA-20261211-107': 'A small treat for a lovely afternoon, Nadia.',
    'LA-20261213-108': 'For Marcus, our favourite traveller. Safe journeys.',
    'LA-20261214-109': 'A bright pick me up for you, Putri.',
    'LA-20261215-110': 'Happy Anniversary Jessica, here is to many more.',
    'LA-20261217-111': 'For Kevin, enjoy the cognac reserve.',
    'LA-20261218-112': 'Merry Christmas, Hannah. Celebrate the season.',
    'LA-20261219-113': 'With gratitude, Dewi. Enjoy the collection.',
    'LA-20261220-114': 'I Love You, Lucas. Always.',
    'LA-20261220-115': 'Happy Birthday, Amanda. Hope this makes you smile.',
    'LA-20261221-116': 'Merry Christmas, Michael. Enjoy the holidays.',
    'LA-20261221-117': 'Happy Birthday from Bali. Enjoy the surprise.',
  };

  const orderInserts = [];
  const itemInserts = [];
  const slotInserts = [];
  const movementInserts = [];
  const financeInserts = [];

  // Procurement finance entries
  for (const p of purchases) {
    financeInserts.push({
      id: uid('fin'),
      entryType: 'PROCUREMENT',
      direction: 'OUTFLOW',
      amountIdr: p.totalCostIdr,
      referenceType: 'purchase',
      referenceId: p.id,
      category: 'Raw Materials',
      description: `${p.supplier} - ${p.note}`,
      createdAt: p.createdAt,
    });
  }

  // Batch production movements & defect loss finance entries (seeded historical batches only,
  // not the Opening Lots, which carry no movement or finance history).
  for (const b of batchInserts) {
    movementInserts.push({
      id: uid('mov'),
      skuId: b.skuId,
      movementType: 'PRODUCTION_IN',
      qtyDeltaOnHand: b.goodQty,
      qtyDeltaReserved: 0,
      unitCostIdr: b.effectiveUnitCostIdr,
      referenceType: 'batch',
      referenceId: b.id,
      note: b.moldsUsed
        ? `${b.moldsUsed} molds → ${b.goodQty} good / ${b.defectQty} defect`
        : `Yield-stable batch (${b.goodQty} units)`,
      createdAt: b.createdAt,
    });
    if (b.defectCostIdr > 0) {
      financeInserts.push({
        id: uid('fin'),
        entryType: 'DEFECT_LOSS',
        direction: 'COST_ALLOCATION',
        amountIdr: b.defectCostIdr,
        referenceType: 'batch',
        referenceId: b.id,
        category: 'Kitchen Yield Loss',
        description: `Mold defect (${b.defectQty} pcs, ${b.defectReason}) on ${b.skuId}`,
        createdAt: b.createdAt,
      });
    }
  }

  // Operating expenses
  financeInserts.push(
    { id: uid('fin'), entryType: 'OPERATING_EXPENSE', direction: 'OUTFLOW', amountIdr: 420000, referenceType: 'manual', referenceId: null, category: 'Chiller & Utilities', description: 'Chocolate tempering room & display chiller electricity', createdAt: daysAgoIso(10, 9) },
    { id: uid('fin'), entryType: 'OPERATING_EXPENSE', direction: 'OUTFLOW', amountIdr: 185000, referenceType: 'manual', referenceId: null, category: 'Gift Packaging & Ribbons', description: 'Satin gold ribbons, insulated ice gel packs & greeting cards', createdAt: daysAgoIso(5, 10) }
  );

  for (const [orderIdx, o] of seedOrders.entries()) {
    const orderId = uid('ord');
    const itemId = uid('itm');
    const createdAt = daysAgoIso(o.daysAgo, 10);
    const deliveryFee = o.deliveryBase + o.deliveryBuffer;
    const isPaidGroup = ['PAID', 'PACKING', 'READY', 'COMPLETED'].includes(o.status);
    const giftNote = GIFT_NOTES_BY_CODE[o.code] || '';

    // Item COGS, slot snapshots and Packing Blueprint slots all derive from the same slot list
    const itemCogsIdr = o.item.slots.reduce((sum, sl) => sum + sl.qty * sl.cost, 0);
    const pralineSlots = o.item.slots
      .filter((sl) => !sl.skuId.startsWith('box-') && !sl.skuId.startsWith('topper-'))
      .flatMap((sl) => Array.from({ length: sl.qty }, () => sl.skuId));

    // Destination coordinates follow the delivery area, with a small per-order offset so pins are distinct
    const areaCenter = BALI_AREAS.find((a) => a.name === o.deliveryArea);
    const centerLat = areaCenter?.lat ?? -8.6656;
    const centerLng = areaCenter?.lng ?? 115.1932;
    const deliveryLat = Number((centerLat + (orderIdx - 8) * 0.0006).toFixed(4));
    const deliveryLng = Number((centerLng + (orderIdx - 8) * 0.0006).toFixed(4));

    // Build realistic visual design payload for Packing Blueprint
    const designPayload =
      o.item.boxId != null
        ? JSON.stringify({
            boxId: o.item.boxId,
            theme: o.item.themeId || 'classic',
            topper: o.item.topperId || 'none',
            topperText: o.item.topperText || '',
            message: giftNote,
            slots: pralineSlots,
          })
        : null;

    orderInserts.push({
      id: orderId,
      orderCode: o.code,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      customerEmail: `${o.customerName.toLowerCase().replace(/[^a-z]/g, '.')}@example.com`,
      deliveryMethod: o.deliveryMethod,
      deliveryArea: o.deliveryArea,
      deliveryLat,
      deliveryLng,
      deliveryDistanceKm: o.distanceKm,
      deliveryAddress: o.deliveryMethod === 'self_pickup' ? 'Atelier Pickup (Padangsambian)' : `Villa / Residence in ${o.deliveryArea}, Bali`,
      deliveryDate: dateStrDaysAgo(Math.max(0, o.daysAgo - 1)),
      deliveryTimeSlot: o.timeSlot,
      deliveryBaseFeeIdr: o.deliveryBase,
      deliveryBufferIdr: o.deliveryBuffer,
      deliveryFeeIdr: deliveryFee,
      subtotalIdr: o.item.price,
      totalIdr: o.item.price + deliveryFee,
      totalCogsIdr: itemCogsIdr,
      paymentMethod: o.paymentMethod,
      status: o.status,
      expiresAt: daysAgoIso(o.daysAgo, 11),
      paidAt: isPaidGroup ? daysAgoIso(o.daysAgo, 10) : null,
      createdAt,
    });

    itemInserts.push({
      id: itemId,
      orderId,
      orderSource: o.item.source,
      catalogPackageId: o.item.packageId,
      boxTemplateId: o.item.boxId,
      themeId: o.item.themeId,
      topperId: o.item.topperId,
      topperText: o.item.topperText,
      giftNote,
      title: o.item.title,
      qty: 1,
      unitPriceIdr: o.item.price,
      unitCostAtSaleIdr: itemCogsIdr,
      designPayloadJson: designPayload,
    });

    for (const sl of o.item.slots) {
      slotInserts.push({
        id: uid('slt'),
        orderItemId: itemId,
        slotIndex: null,
        skuId: sl.skuId,
        qty: sl.qty,
        unitCostAtSaleIdr: sl.cost,
      });
      if (isPaidGroup) {
        movementInserts.push({
          id: uid('mov'),
          skuId: sl.skuId,
          movementType: 'COMMIT_OUT',
          qtyDeltaOnHand: -sl.qty,
          qtyDeltaReserved: 0,
          unitCostIdr: sl.cost,
          referenceType: 'order',
          referenceId: o.code,
          note: `Sold in order ${o.code}`,
          createdAt,
        });
      } else if (o.status === 'PENDING') {
        movementInserts.push({
          id: uid('mov'),
          skuId: sl.skuId,
          movementType: 'RESERVE',
          qtyDeltaOnHand: 0,
          qtyDeltaReserved: sl.qty,
          unitCostIdr: sl.cost,
          referenceType: 'order',
          referenceId: o.code,
          note: `Reserved for pending order ${o.code}`,
          createdAt,
        });
      } else {
        movementInserts.push({
          id: uid('mov'),
          skuId: sl.skuId,
          movementType: o.status === 'EXPIRED' ? 'RELEASE_EXPIRED' : 'RELEASE_FAILED',
          qtyDeltaOnHand: 0,
          qtyDeltaReserved: 0,
          unitCostIdr: sl.cost,
          referenceType: 'order',
          referenceId: o.code,
          note: `Auto-released after ${o.status.toLowerCase()} payment on ${o.code}`,
          createdAt,
        });
      }
    }

    if (isPaidGroup) {
      financeInserts.push({
        id: uid('fin'),
        entryType: 'SALES_REVENUE',
        direction: 'INFLOW',
        amountIdr: o.item.price,
        referenceType: 'order',
        referenceId: o.code,
        category: 'Product Sales',
        description: `${o.code} - ${o.item.title}`,
        createdAt,
      });
      if (deliveryFee > 0) {
        financeInserts.push({
          id: uid('fin'),
          entryType: 'DELIVERY_REVENUE',
          direction: 'INFLOW',
          amountIdr: deliveryFee,
          referenceType: 'order',
          referenceId: o.code,
          category: 'GoSend Delivery',
          description: `${o.code} - ${o.deliveryMethod} (${o.deliveryArea})`,
          createdAt,
        });
      }
      financeInserts.push({
        id: uid('fin'),
        entryType: 'COGS',
        direction: 'COST_ALLOCATION',
        amountIdr: itemCogsIdr,
        referenceType: 'order',
        referenceId: o.code,
        category: 'Cost of Goods Sold',
        description: `Snapshotted COGS for ${o.code}`,
        createdAt,
      });
    }
  }

  await insertChunked(db, orders, orderInserts, 3);
  await insertChunked(db, orderItems, itemInserts, 5);
  await insertChunked(db, orderItemSlots, slotInserts, 12);
  await insertChunked(db, stockMovements, movementInserts, 8);
  await insertChunked(db, financeEntries, financeInserts, 8);

  // 13. Mendiant coin variant SKUs and their Opening Lots (the reset path does not go through ensureSeeded)
  await ensureMendiantCoinVariants(d1);
  await ensureFlavourProfiles(d1);
  // Profiles are inserted with raw D1 statements, so derive the SKU allergen flags here too;
  // otherwise a reset database carries stale nuts/alcohol disclosures.
  await syncSeededSkuAllergenFlags(d1);
  await ensureStarterRecipes(d1);
}

const MENDIANT_COIN_VARIANTS = [
  {
    id: 'mendiant-dark',
    name: 'Dark Chocolate Coin',
    nuts: 1,
    description: '70% dark chocolate coin topped with roasted almond, cashew, and candied orange peel.',
    onHand: 48,
    reorderLevel: 12,
    movingAvgCostIdr: 6800,
  },
  {
    id: 'mendiant-milk',
    name: 'Milk Chocolate Coin',
    nuts: 1,
    description: 'Creamy milk chocolate coin topped with dried fig, hazelnut, and pumpkin seeds.',
    onHand: 44,
    reorderLevel: 12,
    movingAvgCostIdr: 6500,
  },
  {
    id: 'mendiant-white',
    name: 'White Lavender Coin',
    nuts: 0,
    description: 'White chocolate swirled with berry and edible lavender petals.',
    onHand: 36,
    reorderLevel: 10,
    movingAvgCostIdr: 7000,
  },
  {
    id: 'mendiant-matcha',
    name: 'Matcha Goji Coin',
    nuts: 1,
    description: 'Matcha white chocolate coin topped with cashew, goji berry, and white sesame.',
    onHand: 32,
    reorderLevel: 10,
    movingAvgCostIdr: 7400,
  },
  {
    id: 'mendiant-ruby',
    name: 'Ruby Strawberry Coin',
    nuts: 0,
    description: 'Pink ruby-style berry coin topped with freeze-dried strawberry and pumpkin seeds.',
    onHand: 34,
    reorderLevel: 10,
    movingAvgCostIdr: 7600,
  },
];

/**
 * Idempotently ensures individual mendiant coin SKUs exist without modifying existing live data.
 * Each new variant also gets an Opening Lot (`OPENING-<variantId>`) holding its seeded on-hand
 * quantity with a deterministic expiry date spread over 30..365 days, so the SKU's lots sum to
 * its stock total like every other expirable SKU. `INSERT OR IGNORE` leaves existing rows alone.
 */
async function ensureMendiantCoinVariants(d1: D1Database): Promise<void> {
  const now = new Date().toISOString();
  const today = todayWita(new Date(now));
  const stmt = d1.prepare(
    `INSERT OR IGNORE INTO skus (
      id, code, name, sku_type, shape, is_molded, alcohol, nuts,
      description, image_url, on_hand, reserved, reorder_level,
      moving_avg_cost_idr, retail_price_idr, is_active, shelf_life_days, updated_at
    ) VALUES (?, NULL, ?, 'mendiant_coin', NULL, 0, 0, ?, ?, NULL, ?, 0, ?, ?, 0, 1, ?, ?)`
  );
  await d1.batch(
    MENDIANT_COIN_VARIANTS.map((c) =>
      stmt.bind(
        c.id,
        c.name,
        c.nuts,
        c.description,
        c.onHand,
        c.reorderLevel,
        c.movingAvgCostIdr,
        skuShelfLifeDays('mendiant_coin'),
        now
      )
    )
  );

  const lotStmt = d1.prepare(
    `INSERT OR IGNORE INTO production_batches (
      id, sku_id, batch_type, molds_used, theoretical_qty, good_qty, defect_qty, defect_reason,
      total_material_cost_idr, effective_unit_cost_idr, defect_cost_idr, note, expiry_date,
      remaining_qty, created_at
    ) VALUES (?, ?, 'stable_production', NULL, ?, ?, 0, NULL, ?, ?, 0, ?, ?, ?, ?)`
  );
  const span = OPENING_SPREAD_MAX_DAYS - OPENING_SPREAD_MIN_DAYS + 1;
  await d1.batch(
    MENDIANT_COIN_VARIANTS.map((c, index) =>
      lotStmt.bind(
        `OPENING-${c.id}`,
        c.id,
        c.onHand,
        c.onHand,
        c.onHand * c.movingAvgCostIdr,
        c.movingAvgCostIdr,
        OPENING_NOTE,
        addDaysToDate(today, OPENING_SPREAD_MIN_DAYS + ((index * span + hashKey(c.id)) % span)),
        c.onHand,
        now
      )
    )
  );
}

/**
 * Idempotently backfills the 34 seeded Flavour Profiles on upgraded databases.
 * Only runs while the table is completely empty so admin deletions and edits persist across restarts.
 */
async function ensureFlavourProfiles(d1: D1Database): Promise<void> {
  const countRow = await d1
    .prepare('SELECT COUNT(*) AS count FROM flavour_profiles')
    .first<{ count: number }>();
  if (Number(countRow?.count ?? 0) > 0) return;

  const now = new Date().toISOString();
  const stmt = d1.prepare(
    `INSERT OR IGNORE INTO flavour_profiles (
      key, id, sku_id, category, name, description, key_ingredients_json,
      flag_nuts, flag_fruit, flag_alcohol, flag_dairy, flag_gluten, flag_coffee,
      sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  await d1.batch(
    FLAVOUR_PROFILE_SEED.map((profile, index) =>
      stmt.bind(
        profile.key,
        profile.id,
        profile.skuId,
        profile.category,
        profile.name,
        profile.desc,
        JSON.stringify(profile.keyIngredients),
        profile.flags.nuts ? 1 : 0,
        profile.flags.fruit ? 1 : 0,
        profile.flags.alcohol ? 1 : 0,
        profile.flags.dairy ? 1 : 0,
        profile.flags.gluten ? 1 : 0,
        profile.flags.coffee ? 1 : 0,
        index,
        now
      )
    )
  );
}

const STARTER_RECIPE_SEED_MARKER = 'starter-recipes-v1';

/**
 * Idempotently adds starter Recipes for chocolate SKUs that shipped without one
 * (Aged Cognac Nama box, Dark & Milk Mendiant box, generic Mendiant coin, and all five coin variants).
 * Skips any SKU that already has recipe lines so admin edits are preserved. A persisted marker
 * records that the one-time backfill ran, so an admin intentionally clearing a starter Recipe
 * is not undone by later ensureSeeded calls or Worker restarts.
 */
async function ensureStarterRecipes(d1: D1Database): Promise<void> {
  const marker = await d1
    .prepare('SELECT id FROM recipe_seed_state WHERE id = ?')
    .bind(STARTER_RECIPE_SEED_MARKER)
    .first<{ id: string }>();
  if (marker) return;

  const skuIds = Array.from(new Set(EXTRA_CHOCOLATE_RECIPE_SEED.map((r) => r.skuId)));
  const existingCounts = new Map<string, number>();
  for (const skuId of skuIds) {
    const row = await d1
      .prepare('SELECT COUNT(*) AS count FROM sku_recipes WHERE sku_id = ?')
      .bind(skuId)
      .first<{ count: number }>();
    existingCounts.set(skuId, Number(row?.count ?? 0));
  }
  const toInsert = EXTRA_CHOCOLATE_RECIPE_SEED.filter((r) => (existingCounts.get(r.skuId) ?? 0) === 0);

  const stmt = d1.prepare(
    `INSERT OR IGNORE INTO sku_recipes (id, sku_id, raw_material_id, qty_per_unit) VALUES (?, ?, ?, ?)`
  );
  const markStmt = d1.prepare(
    `INSERT OR IGNORE INTO recipe_seed_state (id, seeded_at) VALUES (?, ?)`
  );
  await d1.batch([
    ...toInsert.map((r) => stmt.bind(r.id, r.skuId, r.rawMaterialId, r.qtyPerUnit)),
    markStmt.bind(STARTER_RECIPE_SEED_MARKER, new Date().toISOString()),
  ]);
}

/** Auto-seeds if the D1 database is completely empty (Incognito / fresh deploy safety). */
export async function ensureSeeded(d1: D1Database, db: DB): Promise<void> {
  const existing = await db.select({ id: skus.id }).from(skus).limit(1);
  if (existing.length === 0) {
    await seedDatabase(d1, db);
  }
  await ensureMendiantCoinVariants(d1);
  await ensureFlavourProfiles(d1);
  await syncSeededSkuAllergenFlags(d1);
  await ensureStarterRecipes(d1);
}
