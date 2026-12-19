import { and, eq, lte } from 'drizzle-orm';
import { DB, nowIso } from '../db/client';
import { orderItems, orderItemSlots, orders } from '../db/schema';
import { releaseReservedStock } from './inventory';

export interface OrderSlotRequirement {
  skuId: string;
  qty: number;
  unitCostIdr: number;
}

/** Loads the snapshotted slot requirements for every item on an order. */
export async function loadOrderSlotRequirements(db: DB, orderId: string): Promise<OrderSlotRequirement[]> {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const reqs: OrderSlotRequirement[] = [];
  for (const it of items) {
    const slots = await db.select().from(orderItemSlots).where(eq(orderItemSlots.orderItemId, it.id));
    for (const s of slots) {
      reqs.push({ skuId: s.skuId, qty: s.qty, unitCostIdr: s.unitCostAtSaleIdr });
    }
  }
  return reqs;
}

/**
 * Atomically claims a PENDING order and moves it to EXPIRED, releasing its
 * reservation once. Returns false when another request already claimed it.
 */
export async function expirePendingOrder(
  d1: D1Database,
  db: DB,
  orderId: string,
  orderCode: string
): Promise<boolean> {
  const claim = await d1
    .prepare("UPDATE orders SET status = 'EXPIRED' WHERE id = ? AND status = 'PENDING'")
    .bind(orderId)
    .run();
  if (!claim.meta || claim.meta.changes === 0) return false;
  const reqs = await loadOrderSlotRequirements(db, orderId);
  await releaseReservedStock(d1, db, reqs, orderCode, 'RELEASE_EXPIRED');
  return true;
}

/**
 * Lazily expires every PENDING order whose payment window has elapsed.
 * Safe to call on reads and writes: each order is claimed with a conditional
 * UPDATE, so reserved stock is released at most once per order.
 */
export async function expireStalePendingOrders(d1: D1Database, db: DB, now = nowIso()): Promise<string[]> {
  const stale = await db
    .select({ id: orders.id, orderCode: orders.orderCode })
    .from(orders)
    .where(and(eq(orders.status, 'PENDING'), lte(orders.expiresAt, now)));
  const expiredCodes: string[] = [];
  for (const row of stale) {
    if (await expirePendingOrder(d1, db, row.id, row.orderCode)) {
      expiredCodes.push(row.orderCode);
    }
  }
  return expiredCodes;
}
