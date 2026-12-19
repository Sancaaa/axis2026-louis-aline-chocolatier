import { and, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import { DB } from '../db/client';
import { productionBatches, rawMaterialPurchases, rawMaterials, skuRecipes, skus, stockMovements } from '../db/schema';
import {
  daysToExpiry,
  ExpiryKind,
  ExpiryStatus,
  formatQty,
  lotStatus,
} from './lots';
import { addDaysToDate, daysBetween, isDateString, todayWita, witaDate } from './wita';

// ============================================================================
// USAGE PACE
// ============================================================================

export const EXPIRY_HORIZONS = [3, 7, 14] as const;

/** Quantity consumed on one WITA calendar day (YYYY-MM-DD). */
export interface UsageEvent {
  date: string;
  qty: number;
}

export interface UsagePace {
  /** Weighted daily pace: (q7 × 2 + q8) / 14. */
  pace: number;
  /** Days of history covered: oldest consumption date in the window to today inclusive (1..14), 0 when none. */
  days: number;
}

/**
 * Usage Pace over the 14 WITA days ending today (today-13..today).
 * q7 = today-6..today (today counts), q8 = today-13..today-7. Events outside the window or after today are ignored.
 */
export function computeUsagePace(events: UsageEvent[], today: string): UsagePace {
  const windowStart = addDaysToDate(today, -13);
  const recentStart = addDaysToDate(today, -6);
  let q7 = 0;
  let q8 = 0;
  let oldest: string | null = null;

  for (const event of events) {
    if (typeof event.date !== 'string' || !isDateString(event.date)) continue;
    if (event.date > today || event.date < windowStart) continue;
    if (event.date >= recentStart) q7 += event.qty;
    else q8 += event.qty;
    if (oldest === null || event.date < oldest) oldest = event.date;
  }

  const pace = (q7 * 2 + q8) / 14;
  const days = oldest === null ? 0 : daysBetween(oldest, today) + 1;
  return { pace, days };
}

// ============================================================================
// PROJECTION & RECOMMENDATION
// ============================================================================

export interface ProjectableLot {
  remainingQty: number;
  expiryDate: string | null;
}

export interface LotProjection {
  status: ExpiryStatus;
  /** Usage capped at the days left before expiry (pace × min(horizon, days to expiry)), rounded to one decimal; 0 for an expired lot. */
  projectedUsage: number;
  /** Remaining quantity expected at expiry, whole units, 0 for an expired lot. */
  projectedLeftover: number;
  /** Units per day actually projected before expiry: pace × min(horizon, days to expiry). */
  cappedUsage: number;
  recommendation: string;
}

/** Renders a quantity with its unit: "pcs" reads "N pcs", weight/volume read "Ng"/"Nml". */
function formatQtyUnit(qty: number, unit: string): string {
  return unit === 'pcs' ? `${qty} pcs` : `${qty}${unit}`;
}

/**
 * Projects a lot at the chosen horizon.
 * Expired: no usage, leftover = remaining, recommendation "Write off ...".
 * Fine: usage before expiry is capped at the days left (uncapped when no expiry date);
 * leftover above zero recommends "Leftover expected: ...", otherwise "Use first, ...".
 */
export function projectLot(
  lot: ProjectableLot,
  pace: number,
  horizon: number,
  unit: string,
  today: string
): LotProjection {
  const status = lotStatus(lot.expiryDate, today);

  if (status === 'expired') {
    const writeOffQty = Math.max(0, Math.ceil(lot.remainingQty - 1e-9));
    return {
      status,
      projectedUsage: 0,
      projectedLeftover: lot.remainingQty,
      cappedUsage: 0,
      recommendation: `Write off ${formatQtyUnit(writeOffQty, unit)}`,
    };
  }

  const daysLeft = daysToExpiry(lot.expiryDate, today);
  const capDays = daysLeft === null ? horizon : Math.max(0, Math.min(horizon, daysLeft));
  const cappedUsage = pace * capDays;
  const leftoverRaw = Math.max(0, lot.remainingQty - cappedUsage);
  const leftoverInt = Math.round(leftoverRaw);
  // A sub-unit residue (or float noise) is not a leftover worth acting on.
  const eps = 1e-9;
  const hasLeftover = leftoverRaw > eps && leftoverInt > 0;

  const projectedUsage = Math.round(cappedUsage * 10) / 10;

  if (!hasLeftover) {
    return {
      status,
      projectedUsage,
      projectedLeftover: 0,
      cappedUsage,
      recommendation: 'Use first, will be used up before expiry',
    };
  }

  const cappedDays = daysLeft === null ? null : Math.min(horizon, daysLeft);
  const daysText =
    cappedDays === null || cappedDays === 0
      ? 'by today'
      : `by expiry in ${cappedDays} ${cappedDays === 1 ? 'day' : 'days'}`;
  const leftoverText = formatQtyUnit(leftoverInt, unit);
  const recommendation = `Leftover expected: ${leftoverText} left ${daysText}. Use in next batch or pause buying`;

  return {
    status,
    projectedUsage,
    projectedLeftover: leftoverInt,
    cappedUsage,
    recommendation,
  };
}

// ============================================================================
// EXPIRY REPORT
// ============================================================================

export interface ExpiryReportRow {
  kind: ExpiryKind;
  lotId: string;
  itemId: string;
  name: string;
  unit: string;
  expiryDate: string | null;
  remainingQty: number;
  /** Usage pace per day, rounded to one decimal. */
  usagePace: number;
  /** Days of history the pace is based on (1..14, 0 when none). */
  usageDays: number;
  /** Usage capped at the days left before expiry, rounded to one decimal; 0 for an expired lot. */
  projectedUsage: number;
  /** Remaining quantity expected at expiry (whole units). */
  projectedLeftover: number;
  status: ExpiryStatus;
  recommendation: string;
  shelfLifeDays: number | null;
  receivedAt: string;
}

export interface ShelfLifeItem {
  kind: ExpiryKind;
  id: string;
  name: string;
  unit: string;
  shelfLifeDays: number;
}

export interface ExpiryReport {
  asOf: string;
  today: string;
  horizon: number;
  lots: ExpiryReportRow[];
  shelfLife: { raw: ShelfLifeItem[]; sku: ShelfLifeItem[] };
  alerts: { expiringSoon: number; expired: number };
}

export interface ExpiryAlerts {
  expiringSoon: number;
  expired: number;
  asOf: string;
}

const PRODUCTION_BATCH_TYPES = ['molded_praline', 'stable_production'] as const;

/** SKUs that never expire (packaging, toppers, or no shelf life) stay off the Expiry page. */
function isExpirableSku(sku: { skuType: string; shelfLifeDays: number | null }): boolean {
  if (sku.shelfLifeDays == null) return false;
  return sku.skuType !== 'box_packaging' && sku.skuType !== 'topper';
}

function compareExpiryRows(a: ExpiryReportRow, b: ExpiryReportRow): number {
  const aExpired = a.status === 'expired';
  const bExpired = b.status === 'expired';
  if (aExpired !== bExpired) return aExpired ? -1 : 1;

  if (a.expiryDate !== b.expiryDate) {
    if (a.expiryDate == null) return 1;
    if (b.expiryDate == null) return -1;
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }

  if (a.kind !== b.kind) return a.kind === 'raw' ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  if (a.lotId !== b.lotId) return a.lotId < b.lotId ? -1 : 1;
  return 0;
}

/**
 * Builds the Expiry report for the chosen horizon (3, 7 or 14 days).
 * Rows cover every lot with stock left and an expiry date: raw-material purchases and
 * finished-SKU production batches. Lots with no expiry date never expire and stay off the report.
 */
export async function buildExpiryReport(db: DB, horizon: number = 7, now: Date = new Date()): Promise<ExpiryReport> {
  const today = todayWita(now);
  const windowStart = addDaysToDate(today, -13);
  const windowStartIso = new Date(`${windowStart}T00:00:00.000Z`).toISOString();

  const [rawList, skuList, purchaseLots, batchLots, recipes, recentBatches, commitMovements] = await Promise.all([
    db.select().from(rawMaterials),
    db.select().from(skus),
    db
      .select()
      .from(rawMaterialPurchases)
      .where(and(gt(rawMaterialPurchases.remainingQty, 0), isNotNull(rawMaterialPurchases.expiryDate))),
    db
      .select()
      .from(productionBatches)
      .where(and(gt(productionBatches.remainingQty, 0), isNotNull(productionBatches.expiryDate))),
    db.select().from(skuRecipes),
    db
      .select({
        skuId: productionBatches.skuId,
        theoreticalQty: productionBatches.theoreticalQty,
        createdAt: productionBatches.createdAt,
      })
      .from(productionBatches)
      .where(
        and(
          inArray(productionBatches.batchType, [...PRODUCTION_BATCH_TYPES]),
          gt(productionBatches.createdAt, windowStartIso)
        )
      ),
    db
      .select({
        skuId: stockMovements.skuId,
        qtyDeltaOnHand: stockMovements.qtyDeltaOnHand,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .where(and(eq(stockMovements.movementType, 'COMMIT_OUT'), gt(stockMovements.createdAt, windowStartIso))),
  ]);

  const rawMap = new Map(rawList.map((r) => [r.id, r]));
  const skuMap = new Map(skuList.map((s) => [s.id, s]));

  // Raw-material usage: each production batch ingredient = round(qtyPerUnit × theoreticalQty), dated WITA.
  const recipesBySku = new Map<string, Array<{ rawMaterialId: string; qtyPerUnit: number }>>();
  for (const r of recipes) {
    const list = recipesBySku.get(r.skuId) ?? [];
    list.push({ rawMaterialId: r.rawMaterialId, qtyPerUnit: r.qtyPerUnit });
    recipesBySku.set(r.skuId, list);
  }
  const rawEvents = new Map<string, UsageEvent[]>();
  for (const batch of recentBatches) {
    const lines = recipesBySku.get(batch.skuId);
    if (!lines || lines.length === 0) continue;
    const date = witaDate(batch.createdAt);
    for (const line of lines) {
      const qty = Math.round(line.qtyPerUnit * batch.theoreticalQty);
      if (qty <= 0) continue;
      const list = rawEvents.get(line.rawMaterialId) ?? [];
      list.push({ date, qty });
      rawEvents.set(line.rawMaterialId, list);
    }
  }

  // Finished-SKU usage: committed order outflows, dated WITA.
  const skuEvents = new Map<string, UsageEvent[]>();
  for (const move of commitMovements) {
    if (!move.skuId) continue;
    const qty = Math.abs(move.qtyDeltaOnHand);
    if (qty <= 0) continue;
    const list = skuEvents.get(move.skuId) ?? [];
    list.push({ date: witaDate(move.createdAt), qty });
    skuEvents.set(move.skuId, list);
  }

  const rawPaceCache = new Map<string, UsagePace>();
  const skuPaceCache = new Map<string, UsagePace>();
  const rawPace = (id: string): UsagePace => {
    let cached = rawPaceCache.get(id);
    if (!cached) {
      cached = computeUsagePace(rawEvents.get(id) ?? [], today);
      rawPaceCache.set(id, cached);
    }
    return cached;
  };
  const skuPace = (id: string): UsagePace => {
    let cached = skuPaceCache.get(id);
    if (!cached) {
      cached = computeUsagePace(skuEvents.get(id) ?? [], today);
      skuPaceCache.set(id, cached);
    }
    return cached;
  };

  const lots: ExpiryReportRow[] = [];

  for (const purchase of purchaseLots) {
    if (purchase.remainingQty <= 0 || purchase.expiryDate == null) continue;
    const rm = rawMap.get(purchase.rawMaterialId);
    if (!rm) continue;
    const usage = rawPace(rm.id);
    const projection = projectLot(
      { remainingQty: purchase.remainingQty, expiryDate: purchase.expiryDate ?? null },
      usage.pace,
      horizon,
      rm.unit,
      today
    );
    lots.push({
      kind: 'raw',
      lotId: purchase.id,
      itemId: rm.id,
      name: rm.name,
      unit: rm.unit,
      expiryDate: purchase.expiryDate ?? null,
      remainingQty: purchase.remainingQty,
      usagePace: formatQty(usage.pace),
      usageDays: usage.days,
      projectedUsage: projection.projectedUsage,
      projectedLeftover: projection.projectedLeftover,
      status: projection.status,
      recommendation: projection.recommendation,
      shelfLifeDays: rm.shelfLifeDays ?? null,
      receivedAt: purchase.createdAt,
    });
  }

  for (const batch of batchLots) {
    if (batch.remainingQty <= 0 || batch.expiryDate == null) continue;
    const sku = skuMap.get(batch.skuId);
    if (!sku || !isExpirableSku(sku)) continue;
    const usage = skuPace(sku.id);
    const projection = projectLot(
      { remainingQty: batch.remainingQty, expiryDate: batch.expiryDate ?? null },
      usage.pace,
      horizon,
      'pcs',
      today
    );
    lots.push({
      kind: 'sku',
      lotId: batch.id,
      itemId: sku.id,
      name: sku.name,
      unit: 'pcs',
      expiryDate: batch.expiryDate ?? null,
      remainingQty: batch.remainingQty,
      usagePace: formatQty(usage.pace),
      usageDays: usage.days,
      projectedUsage: projection.projectedUsage,
      projectedLeftover: projection.projectedLeftover,
      status: projection.status,
      recommendation: projection.recommendation,
      shelfLifeDays: sku.shelfLifeDays ?? null,
      receivedAt: batch.createdAt,
    });
  }

  lots.sort(compareExpiryRows);

  const shelfLife = {
    raw: rawList
      .filter((r) => r.shelfLifeDays != null)
      .map((r) => ({
        kind: 'raw' as const,
        id: r.id,
        name: r.name,
        unit: r.unit,
        shelfLifeDays: r.shelfLifeDays as number,
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    sku: skuList
      .filter(isExpirableSku)
      .map((s) => ({
        kind: 'sku' as const,
        id: s.id,
        name: s.name,
        unit: 'pcs',
        shelfLifeDays: s.shelfLifeDays as number,
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
  };

  const alerts = {
    expiringSoon: lots.filter((l) => l.status === 'fine' && l.recommendation.startsWith('Leftover expected')).length,
    expired: lots.filter((l) => l.status === 'expired').length,
  };

  return {
    asOf: today,
    today,
    horizon,
    lots,
    shelfLife,
    alerts,
  };
}

/** Overview alert counts at the 7-day default horizon (or the given horizon). */
export async function getExpiryAlerts(db: DB, horizon: number = 7, now: Date = new Date()): Promise<ExpiryAlerts> {
  const report = await buildExpiryReport(db, horizon, now);
  return { ...report.alerts, asOf: report.asOf };
}
