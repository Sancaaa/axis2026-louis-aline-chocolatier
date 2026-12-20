import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { DB, Env, getDb, nowIso, uid } from '../../db/client';
import {
  financeEntries,
  productionBatches,
  rawMaterialPurchases,
  rawMaterials,
  skus,
  stockMovements,
} from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { buildExpiryReport } from '../../lib/expiry';
import { isLotExpired } from '../../lib/lots';
import { isDateString, todayWita } from '../../lib/wita';
import { requireAdmin } from './middleware';

type BatchQuery = Parameters<DB['batch']>[0][number];

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

async function readJsonObject(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export const adminExpiryRoutes = new Hono<{ Bindings: Env }>();
adminExpiryRoutes.use('*', requireAdmin);

const DEFAULT_HORIZON = 7;
const MAX_SHELF_LIFE_DAYS = 3650;
const SHELF_LIFE_ERROR = `Shelf life must be a whole number of days between 1 and ${MAX_SHELF_LIFE_DAYS}, or empty.`;
const LOT_DATE_ERROR = 'Expiry date must be a valid date in YYYY-MM-DD format, or empty.';
const NON_EXPIRING_SKU_TYPES = ['box_packaging', 'topper'];

/** Expiry report: every lot with stock left, projected at a 3, 7 or 14 day horizon. */
adminExpiryRoutes.get('/', async (c) => {
  const raw = c.req.query('horizon');
  let horizon = DEFAULT_HORIZON;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    if (trimmed !== '') {
      if (!/^(3|7|14)$/.test(trimmed)) {
        return c.json({ error: 'Horizon must be 3, 7 or 14 days.' }, 400);
      }
      horizon = Number(trimmed);
    }
  }

  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const report = await buildExpiryReport(db, horizon);
  return c.json(report);
});

/** Write off an expired lot (raw-material purchase or finished-SKU batch), full remaining or a partial quantity. */
adminExpiryRoutes.post('/write-off', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const kind = body.kind;
  if (kind !== 'raw' && kind !== 'sku') {
    return c.json({ error: 'Kind must be raw or sku.' }, 400);
  }
  const lotId = typeof body.lotId === 'string' ? body.lotId.trim() : '';
  if (!lotId) {
    return c.json({ error: 'Lot id is required.' }, 400);
  }

  let lotExpiryDate: string | null;
  let lotRemaining: number;
  let rawLot: typeof rawMaterialPurchases.$inferSelect | null = null;
  let skuLot: typeof productionBatches.$inferSelect | null = null;
  if (kind === 'raw') {
    const rows = await db.select().from(rawMaterialPurchases).where(eq(rawMaterialPurchases.id, lotId));
    rawLot = rows[0] ?? null;
    if (!rawLot) return c.json({ error: 'Lot not found.' }, 404);
    lotExpiryDate = rawLot.expiryDate ?? null;
    lotRemaining = rawLot.remainingQty;
  } else {
    const rows = await db.select().from(productionBatches).where(eq(productionBatches.id, lotId));
    skuLot = rows[0] ?? null;
    if (!skuLot) return c.json({ error: 'Lot not found.' }, 404);
    lotExpiryDate = skuLot.expiryDate ?? null;
    lotRemaining = skuLot.remainingQty;
  }

  const today = todayWita();
  if (!isLotExpired(lotExpiryDate, today)) {
    return c.json({ error: 'Only expired lots can be written off.' }, 400);
  }
  if (lotRemaining <= 0) {
    return c.json({ error: 'This lot has no remaining quantity to write off.' }, 400);
  }

  const qtyInput = body.qty;
  const qty = qtyInput === undefined || qtyInput === null ? lotRemaining : qtyInput;
  if (!isInteger(qty) || qty <= 0 || qty > lotRemaining) {
    return c.json({ error: `Write-off quantity must be between 1 and ${lotRemaining}.` }, 400);
  }

  const noteInput = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
  const note = noteInput || `Write-off expired lot ${lotId}`;
  const ts = nowIso();
  const movementId = uid('mov');
  const remainingQty = lotRemaining - qty;

  if (kind === 'raw') {
    const lot = rawLot!;
    const [rm] = await db.select().from(rawMaterials).where(eq(rawMaterials.id, lot.rawMaterialId));
    if (!rm) return c.json({ error: 'Raw material not found.' }, 404);

    const unitCostIdr = rm.weightedAvgCost > 0 ? rm.weightedAvgCost : lot.unitCostIdr;
    const lossIdr = Math.round(qty * unitCostIdr);
    const stockQty = Math.max(0, rm.stockQty - qty);

    const writes: BatchQuery[] = [
      db
        .update(rawMaterialPurchases)
        .set({ remainingQty })
        .where(eq(rawMaterialPurchases.id, lotId)),
      db
        .update(rawMaterials)
        .set({ stockQty, updatedAt: ts })
        .where(eq(rawMaterials.id, rm.id)),
      db.insert(stockMovements).values({
        id: movementId,
        skuId: null,
        rawMaterialId: rm.id,
        movementType: 'SPOILAGE',
        qtyDeltaOnHand: -qty,
        qtyDeltaReserved: 0,
        unitCostIdr: Math.round(unitCostIdr),
        referenceType: 'expiry',
        referenceId: lotId,
        note,
        createdAt: ts,
      }),
      db.insert(financeEntries).values({
        id: uid('fin'),
        entryType: 'SPOILAGE_LOSS',
        direction: 'OUTFLOW',
        amountIdr: lossIdr,
        referenceType: 'expiry',
        referenceId: lotId,
        category: 'Inventory Spoilage',
        description: `Spoilage write-off: ${qty}${rm.unit} ${rm.name} - ${note}`,
        createdAt: ts,
      }),
    ];

    await db.batch(writes as [BatchQuery, ...BatchQuery[]]);

    return c.json({ ok: true, wroteOffQty: qty, remainingQty, unitCostIdr, lossIdr, movementId });
  }

  const lot = skuLot!;
  const [sku] = await db.select().from(skus).where(eq(skus.id, lot.skuId));
  if (!sku) return c.json({ error: 'SKU not found.' }, 404);

  // On-hand never drops below reserved: the books only lose the units actually removed.
  // The lot is still reduced by the full requested quantity; the loss is valued on the removed units.
  const onHandDelta = sku.onHand - Math.max(sku.reserved, sku.onHand - qty);
  const unitCostIdr = sku.movingAvgCostIdr;
  const lossIdr = Math.round(onHandDelta * unitCostIdr);

  const writes: BatchQuery[] = [
    db
      .update(productionBatches)
      .set({ remainingQty })
      .where(eq(productionBatches.id, lotId)),
    db
      .update(skus)
      .set({ onHand: sku.onHand - onHandDelta, updatedAt: ts })
      .where(eq(skus.id, sku.id)),
    db.insert(stockMovements).values({
      id: movementId,
      skuId: sku.id,
      rawMaterialId: null,
      movementType: 'SPOILAGE',
      qtyDeltaOnHand: -onHandDelta,
      qtyDeltaReserved: 0,
      unitCostIdr,
      referenceType: 'expiry',
      referenceId: lotId,
      note,
      createdAt: ts,
    }),
    db.insert(financeEntries).values({
      id: uid('fin'),
      entryType: 'SPOILAGE_LOSS',
      direction: 'OUTFLOW',
      amountIdr: lossIdr,
      referenceType: 'expiry',
      referenceId: lotId,
      category: 'Inventory Spoilage',
      description: `Spoilage write-off: ${qty}x ${sku.name} - ${note}`,
      createdAt: ts,
    }),
  ];

  await db.batch(writes as [BatchQuery, ...BatchQuery[]]);

  return c.json({ ok: true, wroteOffQty: qty, remainingQty, unitCostIdr, lossIdr, movementId });
});

/** Accepts null or a whole number of days from 1 to 3650. */
function parseShelfLifeDays(value: unknown): { ok: true; days: number | null } | { ok: false } {
  if (value === null) return { ok: true, days: null };
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_SHELF_LIFE_DAYS) {
    return { ok: false };
  }
  return { ok: true, days: value };
}

/**
 * Changes an item's Shelf Life in days (or clears it with null).
 * Only lots created afterwards pick up the new days; existing lots keep their expiry dates.
 */
adminExpiryRoutes.patch('/shelf-life', async (c) => {
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
  if (kind !== 'raw' && kind !== 'sku') {
    return c.json({ error: 'Kind must be raw or sku.' }, 400);
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) return c.json({ error: 'Item id is required.' }, 400);

  const parsed = parseShelfLifeDays(body.days);
  if (!parsed.ok) return c.json({ error: SHELF_LIFE_ERROR }, 400);

  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  if (kind === 'raw') {
    const found = await db.select().from(rawMaterials).where(eq(rawMaterials.id, id));
    if (found.length === 0) return c.json({ error: 'Raw material not found.' }, 404);
    await db
      .update(rawMaterials)
      .set({ shelfLifeDays: parsed.days, updatedAt: nowIso() })
      .where(eq(rawMaterials.id, id));
    return c.json({ ok: true, kind, id, shelfLifeDays: parsed.days });
  }

  const found = await db.select().from(skus).where(eq(skus.id, id));
  const sku = found[0];
  if (!sku) return c.json({ error: 'SKU not found.' }, 404);
  if (NON_EXPIRING_SKU_TYPES.includes(sku.skuType)) {
    if (parsed.days !== null) {
      return c.json({ error: 'Packaging and toppers do not expire.' }, 400);
    }
    return c.json({ ok: true, kind, id, shelfLifeDays: null });
  }

  await db
    .update(skus)
    .set({ shelfLifeDays: parsed.days, updatedAt: nowIso() })
    .where(eq(skus.id, id));
  return c.json({ ok: true, kind, id, shelfLifeDays: parsed.days });
});

/**
 * Overrides the Expiry Date of one lot (raw purchase or production batch), or clears it with null.
 * A date before today makes the lot expired in the next report; null places it after dated lots in FEFO order.
 */
adminExpiryRoutes.patch('/lot/:kind/:lotId', async (c) => {
  const kind = c.req.param('kind');
  const lotId = c.req.param('lotId');
  if (kind !== 'raw' && kind !== 'sku') {
    return c.json({ error: 'Kind must be raw or sku.' }, 400);
  }
  if (!lotId || lotId.trim() === '') {
    return c.json({ error: 'Lot id is required.' }, 400);
  }

  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  let expiryDate: string | null;
  if (body.expiryDate === null) {
    expiryDate = null;
  } else if (isDateString(body.expiryDate)) {
    expiryDate = body.expiryDate;
  } else {
    return c.json({ error: LOT_DATE_ERROR }, 400);
  }

  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  if (kind === 'raw') {
    const found = await db.select().from(rawMaterialPurchases).where(eq(rawMaterialPurchases.id, lotId));
    if (found.length === 0) return c.json({ error: 'Lot not found.' }, 404);
    await db
      .update(rawMaterialPurchases)
      .set({ expiryDate })
      .where(eq(rawMaterialPurchases.id, lotId));
    return c.json({ ok: true, kind, lotId, expiryDate });
  }

  const found = await db.select().from(productionBatches).where(eq(productionBatches.id, lotId));
  if (found.length === 0) return c.json({ error: 'Lot not found.' }, 404);
  await db
    .update(productionBatches)
    .set({ expiryDate })
    .where(eq(productionBatches.id, lotId));
  return c.json({ ok: true, kind, lotId, expiryDate });
});
