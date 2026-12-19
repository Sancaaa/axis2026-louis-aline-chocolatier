import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { DB, nowIso, uid } from '../db/client';
import { productionBatches, skus, stockMovements } from '../db/schema';
import {
  compareLotsFefo,
  isLotExpired,
  loadSkuLotsMap,
  planSkuConsumption,
  summarizeSkuLots,
  type SkuLot,
} from './lots';
import { todayWita } from './wita';

export interface SkuRequirement {
  skuId: string;
  qty: number;
}

/**
 * Atomically reserves stock across multiple SKUs using conditional D1 SQL updates
 * (`WHERE (on_hand - expired - reserved) >= ?`) so usable stock can never drop below zero.
 * Expired finished-goods lots are dead stock and never count as available.
 */
export async function atomicReserveStock(
  d1: D1Database,
  db: DB,
  requirements: SkuRequirement[],
  orderCode: string
): Promise<{ ok: true; costBySku: Record<string, number> } | { ok: false; error: string; skuId?: string }> {
  // Aggregate duplicate SKU requirements
  const totals = new Map<string, number>();
  for (const r of requirements) {
    if (!r.skuId || r.qty <= 0) continue;
    totals.set(r.skuId, (totals.get(r.skuId) || 0) + r.qty);
  }
  const skuIds = Array.from(totals.keys());
  if (skuIds.length === 0) return { ok: true, costBySku: {} };

  const existingSkus = await db.select().from(skus).where(inArray(skus.id, skuIds));
  const skuMap = new Map(existingSkus.map((s) => [s.id, s]));
  const lotsMap = await loadSkuLotsMap(db, skuIds);
  const today = todayWita();

  // Pre-validate availability cleanly for descriptive error messages
  const expiredBySku = new Map<string, number>();
  for (const [skuId, qty] of totals.entries()) {
    const sku = skuMap.get(skuId);
    if (!sku) {
      return { ok: false, error: `Unknown SKU: ${skuId}`, skuId };
    }
    const { expired } = summarizeSkuLots(lotsMap.get(skuId) ?? [], today);
    const available = sku.onHand - expired - sku.reserved;
    if (available < qty) {
      const expiredNote = expired > 0 ? `, ${expired} expired and blocked from sale` : '';
      return {
        ok: false,
        error: `Insufficient stock for ${sku.name} (need ${qty}, only ${Math.max(0, available)} usable${expiredNote}).`,
        skuId,
      };
    }
    expiredBySku.set(skuId, expired);
  }

  const ts = nowIso();
  const applied: Array<{ skuId: string; qty: number }> = [];

  for (const [skuId, qty] of totals.entries()) {
    // The expired quantity is recomputed in SQL from the lot rows at write time, so a lot that
    // expired between the pre-check and this update cannot be reserved.
    const res = await d1
      .prepare(
        `UPDATE skus
         SET reserved = reserved + ?, updated_at = ?
         WHERE id = ?
           AND reserved >= 0
           AND (on_hand - reserved - COALESCE((
             SELECT SUM(b.remaining_qty) FROM production_batches b
             WHERE b.sku_id = skus.id AND b.expiry_date IS NOT NULL AND b.expiry_date < ? AND b.remaining_qty > 0
           ), 0)) >= ?`
      )
      .bind(qty, ts, skuId, today, qty)
      .run();

    if (!res.meta || res.meta.changes === 0) {
      // Roll back already-reserved SKUs in this request
      for (const prev of applied) {
        await d1
          .prepare('UPDATE skus SET reserved = MAX(0, reserved - ?), updated_at = ? WHERE id = ?')
          .bind(prev.qty, ts, prev.skuId)
          .run();
      }
      const sku = skuMap.get(skuId);
      const expired = expiredBySku.get(skuId) ?? 0;
      const expiredNote = expired > 0 ? ` (${expired} expired and blocked from sale)` : '';
      return {
        ok: false,
        error: `Stock just changed for ${sku?.name || skuId}. Please review your cart.${expiredNote}`,
        skuId,
      };
    }
    applied.push({ skuId, qty });
  }

  // Write immutable RESERVE audit rows
  const costBySku: Record<string, number> = {};
  const movementRows = applied.map(({ skuId, qty }) => {
    const sku = skuMap.get(skuId)!;
    costBySku[skuId] = sku.movingAvgCostIdr;
    return {
      id: uid('mov'),
      skuId,
      movementType: 'RESERVE',
      qtyDeltaOnHand: 0,
      qtyDeltaReserved: qty,
      unitCostIdr: sku.movingAvgCostIdr,
      referenceType: 'order',
      referenceId: orderCode,
      note: `Reserved for pending order ${orderCode}`,
      createdAt: ts,
    };
  });
  for (let i = 0; i < movementRows.length; i += 8) {
    await db.insert(stockMovements).values(movementRows.slice(i, i + 8));
  }

  return { ok: true, costBySku };
}

/**
 * Plans one finished-goods lot consumption plan for a SKU's current lots.
 * FEFO over unexpired lots; when usable lots cannot cover the quantity (the aggregate on-hand may
 * include stock with no lot rows), every usable lot's remaining quantity is consumed instead so
 * the lots keep matching the stock total as closely as they can. Lots are aggregated by id
 * because the allocation walk should never take more than a lot holds.
 */
function planSkuCommit(qty: number, lots: SkuLot[], today: string): Map<string, number> {
  const takes = new Map<string, number>();
  const add = (lotId: string, take: number) => {
    if (take > 0) takes.set(lotId, (takes.get(lotId) ?? 0) + take);
  };
  const plan = planSkuConsumption(qty, lots, today);
  if (plan.ok) {
    for (const a of plan.allocations) add(a.lotId, a.take);
    return takes;
  }
  const unexpired = lots
    .filter((l) => l.remainingQty > 0 && !isLotExpired(l.expiryDate, today))
    .sort(compareLotsFefo);
  let left = qty;
  for (const lot of unexpired) {
    if (left <= 0) break;
    const take = Math.min(lot.remainingQty, left);
    add(lot.id, take);
    left -= take;
  }
  return takes;
}

/**
 * Moves finished-goods lots for a consumption (`commit`: FEFO, expired lots skipped, oldest first)
 * or a restock (quantity goes back on the newest applicable lot). SKUs without any lot rows are
 * left untouched so the aggregate stock stays the single source of truth for legacy rows.
 *
 * Every lot update is conditional on the lot still holding the planned quantity, so a concurrent
 * write can never drive a lot below zero. A conflict is retried once from a fresh read of the
 * lots; if it still cannot be applied the lots are left as they are (the aggregate stock move
 * still stands, and lots are never allowed to block a payment or a cancellation).
 */
async function moveSkuLots(db: DB, qtyBySku: Map<string, number>, mode: 'commit' | 'restock'): Promise<void> {
  const skuIds = Array.from(qtyBySku.keys()).filter((id) => (qtyBySku.get(id) ?? 0) > 0);
  if (skuIds.length === 0) return;
  const today = todayWita();
  if (mode === 'commit') {
    const lotsMap = await loadSkuLotsMap(db, skuIds);
    // SKUs whose lots changed after they were read; they get one retry from a fresh read below.
    const conflicted = new Set<string>();
    for (const skuId of skuIds) {
      const qty = qtyBySku.get(skuId)!;
      const lots = lotsMap.get(skuId) ?? [];
      if (lots.length === 0) continue;
      const takes = planSkuCommit(qty, lots, today);
      for (const [lotId, take] of takes.entries()) {
        const res = await db
          .update(productionBatches)
          .set({ remainingQty: sql`${productionBatches.remainingQty} - ${take}` })
          .where(and(eq(productionBatches.id, lotId), gte(productionBatches.remainingQty, take)));
        if (res.meta?.changes !== 1) {
          conflicted.add(skuId);
          break;
        }
      }
    }
    if (conflicted.size === 0) return;
    const retryIds = Array.from(conflicted);
    const freshLotsMap = await loadSkuLotsMap(db, retryIds);
    for (const skuId of retryIds) {
      const qty = qtyBySku.get(skuId)!;
      const lots = freshLotsMap.get(skuId) ?? [];
      if (lots.length === 0) continue;
      const takes = planSkuCommit(qty, lots, today);
      for (const [lotId, take] of takes.entries()) {
        const res = await db
          .update(productionBatches)
          .set({ remainingQty: sql`${productionBatches.remainingQty} - ${take}` })
          .where(and(eq(productionBatches.id, lotId), gte(productionBatches.remainingQty, take)));
        if (res.meta?.changes !== 1) break;
      }
    }
    return;
  }

  const lotsMap = await loadSkuLotsMap(db, skuIds);
  for (const skuId of skuIds) {
    const qty = qtyBySku.get(skuId)!;
    const lots = lotsMap.get(skuId) ?? [];
    if (lots.length === 0) continue;
    // Newest applicable lot first (latest expiry, then most recently created): a cancelled paid
    // order goes back to the freshest lot. Expired lots are only used when nothing else exists.
    const candidates = lots.filter((l) => !isLotExpired(l.expiryDate, today));
    const pool = candidates.length > 0 ? candidates : lots;
    const target = [...pool].sort((a, b) => compareLotsFefo(b, a))[0];
    await db
      .update(productionBatches)
      .set({ remainingQty: sql`${productionBatches.remainingQty} + ${qty}` })
      .where(eq(productionBatches.id, target.id));
  }
}

/** Commits reserved stock on PAID transition (`on_hand -= qty`, `reserved -= qty`) and deducts lots FEFO. */
export async function commitReservedStock(
  d1: D1Database,
  db: DB,
  requirements: Array<{ skuId: string; qty: number; unitCostIdr: number }>,
  orderCode: string
): Promise<void> {
  const aggregated = new Map<string, { qty: number; unitCostIdr: number }>();
  for (const r of requirements) {
    if (!r.skuId || r.qty <= 0) continue;
    const prev = aggregated.get(r.skuId);
    aggregated.set(r.skuId, {
      qty: (prev?.qty || 0) + r.qty,
      unitCostIdr: r.unitCostIdr,
    });
  }
  if (aggregated.size === 0) return;
  const ts = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const movementRows = [];

  for (const [skuId, { qty, unitCostIdr }] of aggregated.entries()) {
    stmts.push(
      d1
        .prepare(
          'UPDATE skus SET on_hand = MAX(0, on_hand - ?), reserved = MAX(0, reserved - ?), updated_at = ? WHERE id = ?'
        )
        .bind(qty, qty, ts, skuId)
    );
    movementRows.push({
      id: uid('mov'),
      skuId,
      movementType: 'COMMIT_OUT',
      qtyDeltaOnHand: -qty,
      qtyDeltaReserved: -qty,
      unitCostIdr,
      referenceType: 'order',
      referenceId: orderCode,
      note: `Committed stock on payment confirmation for ${orderCode}`,
      createdAt: ts,
    });
  }

  const qtyBySku = new Map(Array.from(aggregated.entries()).map(([k, v]) => [k, v.qty]));
  await moveSkuLots(db, qtyBySku, 'commit');
  if (stmts.length > 0) await d1.batch(stmts);
  for (let i = 0; i < movementRows.length; i += 8) {
    await db.insert(stockMovements).values(movementRows.slice(i, i + 8));
  }
}

/** Auto-releases reserved stock on FAILED / EXPIRED / Cancelled-Pending (`reserved -= qty`). */
export async function releaseReservedStock(
  d1: D1Database,
  db: DB,
  requirements: Array<{ skuId: string; qty: number; unitCostIdr: number }>,
  orderCode: string,
  reason: 'RELEASE_FAILED' | 'RELEASE_EXPIRED' | 'CANCEL_RESTOCK'
): Promise<void> {
  // Releasing a hold only lowers reserved; lots are untouched because on_hand does not change.
  const aggregated = new Map<string, { qty: number; unitCostIdr: number }>();
  for (const r of requirements) {
    if (!r.skuId || r.qty <= 0) continue;
    const prev = aggregated.get(r.skuId);
    aggregated.set(r.skuId, {
      qty: (prev?.qty || 0) + r.qty,
      unitCostIdr: r.unitCostIdr,
    });
  }
  if (aggregated.size === 0) return;
  const ts = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const movementRows = [];

  for (const [skuId, { qty, unitCostIdr }] of aggregated.entries()) {
    stmts.push(
      d1
        .prepare('UPDATE skus SET reserved = MAX(0, reserved - ?), updated_at = ? WHERE id = ?')
        .bind(qty, ts, skuId)
    );
    movementRows.push({
      id: uid('mov'),
      skuId,
      movementType: reason,
      qtyDeltaOnHand: 0,
      qtyDeltaReserved: -qty,
      unitCostIdr,
      referenceType: 'order',
      referenceId: orderCode,
      note: `Auto-released reserved stock (${reason}) for ${orderCode}`,
      createdAt: ts,
    });
  }

  if (stmts.length > 0) await d1.batch(stmts);
  for (let i = 0; i < movementRows.length; i += 8) {
    await db.insert(stockMovements).values(movementRows.slice(i, i + 8));
  }
}

/** Restores on_hand stock when an already PAID order is cancelled before shipping. */
export async function restoreCommittedStock(
  d1: D1Database,
  db: DB,
  requirements: Array<{ skuId: string; qty: number; unitCostIdr: number }>,
  orderCode: string
): Promise<void> {
  const aggregated = new Map<string, { qty: number; unitCostIdr: number }>();
  for (const r of requirements) {
    if (!r.skuId || r.qty <= 0) continue;
    const prev = aggregated.get(r.skuId);
    aggregated.set(r.skuId, {
      qty: (prev?.qty || 0) + r.qty,
      unitCostIdr: r.unitCostIdr,
    });
  }
  if (aggregated.size === 0) return;
  const ts = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const movementRows = [];

  for (const [skuId, { qty, unitCostIdr }] of aggregated.entries()) {
    stmts.push(
      d1
        .prepare(
          `UPDATE skus
           SET on_hand = on_hand + ?, updated_at = ?
           WHERE id = ?
             AND EXISTS (SELECT 1 FROM production_batches b WHERE b.sku_id = skus.id)`
        )
        .bind(qty, ts, skuId)
    );
    movementRows.push({
      id: uid('mov'),
      skuId,
      movementType: 'CANCEL_RESTOCK',
      qtyDeltaOnHand: qty,
      qtyDeltaReserved: 0,
      unitCostIdr,
      referenceType: 'order',
      referenceId: orderCode,
      note: `Restocked from cancelled paid order ${orderCode}`,
      createdAt: ts,
    });
  }

  const qtyBySku = new Map(Array.from(aggregated.entries()).map(([k, v]) => [k, v.qty]));
  await moveSkuLots(db, qtyBySku, 'restock');
  if (stmts.length > 0) await d1.batch(stmts);
  for (let i = 0; i < movementRows.length; i += 8) {
    await db.insert(stockMovements).values(movementRows.slice(i, i + 8));
  }
}

/** Helper to refresh single SKU row. */
export async function getSkuById(db: DB, skuId: string) {
  const rows = await db.select().from(skus).where(eq(skus.id, skuId));
  return rows[0] || null;
}
