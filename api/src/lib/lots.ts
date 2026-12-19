import { and, asc, eq, gt, gte, inArray, isNotNull, lte, or } from 'drizzle-orm';
import { DB, nowIso, uid } from '../db/client';
import { productionBatches, rawMaterialPurchases, rawMaterials, skuRecipes, skus } from '../db/schema';
import { todayWita, witaDate } from './wita';

// ============================================================================
// SHELF-LIFE DEFAULTS
// ============================================================================

export const RAW_SHELF_LIFE_DAYS: Record<string, number> = {
  'rm-cream': 7,
  'rm-fruit-jam': 14,
  'rm-butter': 21,
  'rm-liqueur': 30,
  'rm-dark-couv': 180,
  'rm-milk-couv': 180,
  'rm-white-couv': 180,
  'rm-nuts': 180,
  'rm-matcha': 365,
  'rm-cocoa-color': 365,
  'rm-feuilletine': 365,
  'rm-dried-fruits': 365,
};

export const SKU_SHELF_LIFE_DAYS: Record<string, number> = {
  art_praline: 21,
  passion_praline: 21,
  nama: 14,
  mendiant: 14,
  mendiant_coin: 14,
};

// ============================================================================
// LOT READERS
// ============================================================================

export interface RawLot {
  id: string;
  rawMaterialId: string;
  qty: number;
  remainingQty: number;
  expiryDate: string | null;
  createdAt: string;
}

export interface SkuLot {
  id: string;
  skuId: string;
  qty: number;
  remainingQty: number;
  expiryDate: string | null;
  createdAt: string;
}

/** Days from today until expiry; null when the lot has no expiry date. Negative when expired. */
export function daysToExpiry(expiryDate: string | null, today: string): number | null {
  if (!expiryDate) return null;
  return Math.round(
    (new Date(`${expiryDate}T00:00:00.000Z`).getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) / 86_400_000
  );
}

/** A lot is expired when its expiry date is strictly before today (WITA). Usable on its expiry date. */
export function isLotExpired(expiryDate: string | null, today: string = todayWita()): boolean {
  return expiryDate != null && expiryDate < today;
}

/** FEFO order: earliest expiry first, lots without an expiry date last, then oldest first. */
export function compareLotsFefo(
  a: { expiryDate: string | null; createdAt: string; id: string },
  b: { expiryDate: string | null; createdAt: string; id: string }
): number {
  if (a.expiryDate !== b.expiryDate) {
    if (a.expiryDate == null) return 1;
    if (b.expiryDate == null) return -1;
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export async function getRawLots(db: DB, rawMaterialId: string): Promise<RawLot[]> {
  const rows = await db
    .select()
    .from(rawMaterialPurchases)
    .where(eq(rawMaterialPurchases.rawMaterialId, rawMaterialId));
  return rows.map((r) => ({
    id: r.id,
    rawMaterialId: r.rawMaterialId,
    qty: r.qtyPurchased,
    remainingQty: r.remainingQty,
    expiryDate: r.expiryDate,
    createdAt: r.createdAt,
  }));
}

export async function getSkuLots(db: DB, skuId: string): Promise<SkuLot[]> {
  const rows = await db.select().from(productionBatches).where(eq(productionBatches.skuId, skuId));
  return rows.map((r) => ({
    id: r.id,
    skuId: r.skuId,
    qty: r.goodQty,
    remainingQty: r.remainingQty,
    expiryDate: r.expiryDate,
    createdAt: r.createdAt,
  }));
}

/** Loads finished-goods lots for a set of SKUs, keyed by SKU. */
export async function loadSkuLotsMap(db: DB, skuIds: string[]): Promise<Map<string, SkuLot[]>> {
  const map = new Map<string, SkuLot[]>();
  if (skuIds.length === 0) return map;
  const rows = await db
    .select({
      id: productionBatches.id,
      skuId: productionBatches.skuId,
      goodQty: productionBatches.goodQty,
      remainingQty: productionBatches.remainingQty,
      expiryDate: productionBatches.expiryDate,
      createdAt: productionBatches.createdAt,
    })
    .from(productionBatches)
    .where(inArray(productionBatches.skuId, skuIds));
  for (const r of rows) {
    const list = map.get(r.skuId) ?? [];
    list.push({
      id: r.id,
      skuId: r.skuId,
      qty: r.goodQty,
      remainingQty: r.remainingQty,
      expiryDate: r.expiryDate,
      createdAt: r.createdAt,
    });
    map.set(r.skuId, list);
  }
  return map;
}

export interface LotAllocation {
  lotId: string;
  take: number;
}

export interface SkuLotSummary {
  usable: number;
  expired: number;
}

/** Splits finished-goods lots of one SKU into usable (unexpired) and expired remaining quantity. */
export function summarizeSkuLots(
  lots: Pick<SkuLot, 'expiryDate' | 'remainingQty'>[],
  today: string = todayWita()
): SkuLotSummary {
  let usable = 0;
  let expired = 0;
  for (const lot of lots) {
    if (lot.remainingQty <= 0) continue;
    if (isLotExpired(lot.expiryDate, today)) expired += lot.remainingQty;
    else usable += lot.remainingQty;
  }
  return { usable, expired };
}

/** Available stock for a finished SKU on the storefront: unexpired remaining quantity minus reserved. */
export function storefrontAvailable(onHand: number, reserved: number, expiredQty: number): number {
  return Math.max(0, onHand - expiredQty - reserved);
}

// ============================================================================
// FEFO CONSUMPTION PLANS
// ============================================================================

export interface RawShortage {
  rawMaterialId: string;
  name: string;
  unit: string;
  need: number;
  usable: number;
  expired: number;
  noExpiry: number;
}

export interface RawConsumptionPlan {
  allocations: Map<string, LotAllocation[]>;
  expiredByRaw: Map<string, number>;
  shortages: RawShortage[];
}

/**
 * Plans FEFO consumption of raw-material lots: earliest expiry first, expired lots skipped
 * (counted for the shortage message), lots without an expiry date used last.
 */
export function planRawConsumption(
  usage: Map<string, number>,
  rawMap: Map<string, { name: string; unit: string }>,
  lotsByRaw: Map<string, RawLot[]>,
  today: string = todayWita()
): RawConsumptionPlan {
  const allocations = new Map<string, LotAllocation[]>();
  const expiredByRaw = new Map<string, number>();
  const shortages: RawShortage[] = [];

  for (const [rmId, need] of usage.entries()) {
    const lots = (lotsByRaw.get(rmId) ?? []).filter((l) => l.remainingQty > 0);
    const expiredQty = lots
      .filter((l) => isLotExpired(l.expiryDate, today))
      .reduce((sum, l) => sum + l.remainingQty, 0);
    if (expiredQty > 0) expiredByRaw.set(rmId, expiredQty);
    const unexpired = lots.filter((l) => !isLotExpired(l.expiryDate, today)).sort(compareLotsFefo);
    const usable = unexpired.reduce((sum, l) => sum + l.remainingQty, 0);

    if (usable < need) {
      const rm = rawMap.get(rmId);
      const noExpiry = unexpired.filter((l) => l.expiryDate == null).reduce((sum, l) => sum + l.remainingQty, 0);
      shortages.push({
        rawMaterialId: rmId,
        name: rm?.name ?? rmId,
        unit: rm?.unit ?? '',
        need,
        usable,
        expired: expiredQty,
        noExpiry,
      });
      continue;
    }

    let left = need;
    const take: LotAllocation[] = [];
    for (const lot of unexpired) {
      if (left <= 0) break;
      const q = Math.min(lot.remainingQty, left);
      if (q > 0) {
        take.push({ lotId: lot.id, take: q });
        left -= q;
      }
    }
    allocations.set(rmId, take);
  }

  return { allocations, expiredByRaw, shortages };
}

export function formatRawShortage(shortage: RawShortage): string {
  if (shortage.expired > 0) {
    return `Insufficient ${shortage.name}: ${shortage.usable}${shortage.unit} usable, ${shortage.expired}${shortage.unit} expired. Write off the expired lot first.`;
  }
  return `Insufficient ${shortage.name}: need ${shortage.need}${shortage.unit}, have ${shortage.usable}${shortage.unit}.`;
}

/** Plans FEFO consumption of finished-goods lots (unexpired only, earliest expiry first). */
export function planSkuConsumption(
  qty: number,
  lots: SkuLot[],
  today: string = todayWita()
): { ok: true; allocations: LotAllocation[] } | { ok: false; usable: number; expired: number } {
  const summary = summarizeSkuLots(lots, today);
  if (summary.usable < qty) return { ok: false, ...summary };
  let left = qty;
  const allocations: LotAllocation[] = [];
  const unexpired = lots
    .filter((l) => l.remainingQty > 0 && !isLotExpired(l.expiryDate, today))
    .sort(compareLotsFefo);
  for (const lot of unexpired) {
    if (left <= 0) break;
    const take = Math.min(lot.remainingQty, left);
    if (take > 0) {
      allocations.push({ lotId: lot.id, take });
      left -= take;
    }
  }
  return { ok: true, allocations };
}

/** The lot with the latest expiry date among the unexpired ones, used when restocking from a cancelled order. */
export function newestSkuLot(lots: SkuLot[], today: string = todayWita()): SkuLot | null {
  const candidates = lots.filter((l) => !isLotExpired(l.expiryDate, today));
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => compareLotsFefo(b, a))[0];
}

// ============================================================================
// EXPIRY HELPERS
// ============================================================================

export type ExpiryKind = 'raw' | 'sku';

export type ExpiryStatus = 'fine' | 'expired';

export function lotStatus(expiryDate: string | null, today: string = todayWita()): ExpiryStatus {
  return isLotExpired(expiryDate, today) ? 'expired' : 'fine';
}

/** Formats a number with at most one decimal, without trailing ".0". */
export function formatQty(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Rounds a positive quantity up to a whole unit for leftover text. */
export function ceilQty(value: number): number {
  return Math.ceil(value - 1e-9);
}

// Re-exported so callers can import the expiry helper set from one place.
export { uid, nowIso, witaDate };
