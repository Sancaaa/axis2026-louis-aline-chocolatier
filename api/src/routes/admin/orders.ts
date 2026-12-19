import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { Env, getDb, nowIso, uid } from '../../db/client';
import { financeEntries, orderItems, orderItemSlots, orders, skus } from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { releaseReservedStock, restoreCommittedStock } from '../../lib/inventory';
import { expireStalePendingOrders, loadOrderSlotRequirements } from '../../lib/orderLifecycle';
import { requireAdmin } from './middleware';

export const adminOrdersRoutes = new Hono<{ Bindings: Env }>();
adminOrdersRoutes.use('*', requireAdmin);

const ADMIN_STATUS_TARGETS = new Set(['PACKING', 'READY', 'COMPLETED', 'CANCELLED']);

// Admin fulfillment transitions. PENDING orders leave through payment handling;
// cancelling is only allowed before packing (PENDING / PAID), and terminal states are immutable.
const ALLOWED_ADMIN_TRANSITIONS: Record<string, readonly string[]> = {
  PENDING: ['CANCELLED'],
  PAID: ['PACKING', 'CANCELLED'],
  PACKING: ['READY'],
  READY: ['COMPLETED'],
};

adminOrdersRoutes.get('/', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  await expireStalePendingOrders(c.env.DB, db);

  const [allOrders, allItems, allSlots, allSkus] = await Promise.all([
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(orderItems),
    db.select().from(orderItemSlots),
    db.select().from(skus),
  ]);

  const skuMap = new Map(allSkus.map((s) => [s.id, s]));
  const slotsByItem = new Map<string, typeof allSlots>();
  for (const sl of allSlots) {
    const arr = slotsByItem.get(sl.orderItemId) || [];
    arr.push(sl);
    slotsByItem.set(sl.orderItemId, arr);
  }
  const itemsByOrder = new Map<string, Array<Record<string, unknown>>>();
  for (const it of allItems) {
    const arr = itemsByOrder.get(it.orderId) || [];
    arr.push({
      ...it,
      designPayload: it.designPayloadJson ? JSON.parse(it.designPayloadJson) : null,
      slots: (slotsByItem.get(it.id) || []).map((s) => ({
        ...s,
        skuName: skuMap.get(s.skuId)?.name || s.skuId,
        skuType: skuMap.get(s.skuId)?.skuType || '',
      })),
    });
    itemsByOrder.set(it.orderId, arr);
  }

  return c.json({
    orders: allOrders.map((o) => ({
      ...o,
      grossProfitIdr: o.subtotalIdr - o.totalCogsIdr,
      grossMarginPct: o.subtotalIdr > 0 ? Math.round(((o.subtotalIdr - o.totalCogsIdr) / o.subtotalIdr) * 1000) / 10 : 0,
      items: itemsByOrder.get(o.id) || [],
    })),
  });
});

adminOrdersRoutes.patch('/:code/status', async (c) => {
  const db = getDb(c.env.DB);
  const code = c.req.param('code');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }
  const status = (body as { status?: unknown }).status;
  if (typeof status !== 'string' || !ADMIN_STATUS_TARGETS.has(status)) {
    return c.json({ error: 'Invalid status transition.' }, 400);
  }

  await expireStalePendingOrders(c.env.DB, db);

  const found = await db.select().from(orders).where(eq(orders.orderCode, code));
  const order = found[0];
  if (!order) return c.json({ error: 'Order not found.' }, 404);

  const allowedTargets = ALLOWED_ADMIN_TRANSITIONS[order.status] || [];
  if (!allowedTargets.includes(status)) {
    return c.json({ error: `Cannot move order from ${order.status} to ${status}.` }, 409);
  }

  // Claim the transition atomically so replayed or concurrent requests cannot repeat side effects.
  const claim = await c.env.DB
    .prepare('UPDATE orders SET status = ? WHERE id = ? AND status = ?')
    .bind(status, order.id, order.status)
    .run();
  if (!claim.meta || claim.meta.changes === 0) {
    return c.json({ error: 'Order status changed concurrently. Refresh and try again.' }, 409);
  }

  try {
    if (status === 'CANCELLED') {
      const reqs = await loadOrderSlotRequirements(db, order.id);
      const wasPaid = order.status === 'PAID' || Boolean(order.paidAt);
      if (!wasPaid) {
        // Unpaid reservation: release held units only; never touch on_hand or book a refund.
        await releaseReservedStock(c.env.DB, db, reqs, code, 'CANCEL_RESTOCK');
      } else {
        await restoreCommittedStock(c.env.DB, db, reqs, code);
        await db.insert(financeEntries).values({
          id: uid('fin'),
          entryType: 'REFUND',
          direction: 'OUTFLOW',
          amountIdr: order.totalIdr,
          referenceType: 'order',
          referenceId: code,
          category: 'Order Refund',
          description: `Refund & stock restoration for cancelled order ${code}`,
          createdAt: nowIso(),
        });
      }
    }
  } catch (err) {
    // Release the claimed transition if the stock or finance side effects failed.
    await c.env.DB.prepare('UPDATE orders SET status = ? WHERE id = ? AND status = ?')
      .bind(order.status, order.id, status)
      .run()
      .catch(() => undefined);
    throw err;
  }

  return c.json({ ok: true, orderCode: code, status });
});
