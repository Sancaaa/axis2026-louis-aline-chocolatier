import { Context, Hono } from 'hono';
import {
  and,
  desc,
  eq,
  inArray,
  sql,
} from 'drizzle-orm';
import { DB, Env, getDb, nowIso, uid } from '../../db/client';
import {
  financeEntries,
  moldProfiles,
  productionBatches,
  rawMaterialPurchases,
  rawMaterials,
  skuRecipes,
  skus,
  stockMovements,
} from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { calcMoldBatchCosting, calcWeightedAverageCost } from '../../lib/costing';
import { formatRawShortage, loadSkuLotsMap, planRawConsumption, summarizeSkuLots, type RawLot } from '../../lib/lots';
import { addDaysToDate, isDateString, todayWita } from '../../lib/wita';
import { requireAdmin } from './middleware';

export const adminInventoryRoutes = new Hono<{ Bindings: Env }>();
adminInventoryRoutes.use('*', requireAdmin);

const BATCH_TYPES = ['molded_praline', 'stable_production', 'supplier_restock'] as const;
type BatchType = (typeof BATCH_TYPES)[number];
const ADJUSTMENT_TYPES = ['SPOILAGE', 'ADJUSTMENT'] as const;
type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

type BatchQuery = Parameters<DB['batch']>[0][number];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

type ExpiryInput = { ok: true; value: string | undefined } | { ok: false };

/**
 * Reads the optional `expiryDate` override from a request body.
 * Absent or null -> undefined (use the calculated date); a valid YYYY-MM-DD string -> that date;
 * anything else -> malformed.
 */
function readExpiryOverride(value: unknown): ExpiryInput {
  if (value === undefined || value === null || value === '') return { ok: true, value: undefined };
  if (!isDateString(value)) return { ok: false };
  return { ok: true, value };
}

/** Calculates a lot's expiry date: an explicit override wins, otherwise today (WITA) + shelf life, or null. */
function resolveExpiryDate(override: string | undefined, shelfLifeDays: number | null, today: string): string | null {
  if (override !== undefined) return override;
  if (shelfLifeDays == null) return null;
  return addDaysToDate(today, shelfLifeDays);
}

async function readJsonObject(c: Context<{ Bindings: Env }>): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

adminInventoryRoutes.get('/overview', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  const [rawList, purchaseList, molds, skuList, recipes, batches] = await Promise.all([
    db.select().from(rawMaterials),
    db.select().from(rawMaterialPurchases).orderBy(desc(rawMaterialPurchases.createdAt)).limit(30),
    db.select().from(moldProfiles),
    db.select().from(skus),
    db.select().from(skuRecipes),
    db.select().from(productionBatches).orderBy(desc(productionBatches.createdAt)).limit(40),
  ]);

  const rawMap = new Map(rawList.map((r) => [r.id, r]));
  const skuMap = new Map(skuList.map((s) => [s.id, s]));
  const today = todayWita();
  const skuLotsMap = await loadSkuLotsMap(db, skuList.map((s) => s.id));

  // Precompute BOM cost per theoretical unit for each SKU based on current raw material WAC
  const bomBySku: Record<string, Array<{ rawMaterialId: string; rawName: string; unit: string; qtyPerUnit: number; unitCost: number }>> = {};
  for (const r of recipes) {
    const rm = rawMap.get(r.rawMaterialId);
    if (!rm) continue;
    if (!bomBySku[r.skuId]) bomBySku[r.skuId] = [];
    bomBySku[r.skuId].push({
      rawMaterialId: rm.id,
      rawName: rm.name,
      unit: rm.unit,
      qtyPerUnit: r.qtyPerUnit,
      unitCost: rm.weightedAvgCost,
    });
  }

  return c.json({
    rawMaterials: rawList.map((r) => ({
      ...r,
      priceDeltaPct:
        r.prevUnitCost > 0 ? Math.round(((r.lastUnitCost - r.prevUnitCost) / r.prevUnitCost) * 1000) / 10 : 0,
      isLowStock: r.stockQty <= r.reorderLevel,
    })),
    recentPurchases: purchaseList.map((p) => ({
      ...p,
      rawMaterialName: rawMap.get(p.rawMaterialId)?.name || p.rawMaterialId,
      unit: rawMap.get(p.rawMaterialId)?.unit || 'g',
    })),
    moldProfiles: molds,
    skus: skuList.map((s) => {
      const { expired: expiredQty } = summarizeSkuLots(skuLotsMap.get(s.id) ?? [], today);
      // Sellable stock excludes expired lots; on-hand still reports everything on the shelf.
      const available = Math.max(0, s.onHand - expiredQty - s.reserved);
      return {
        ...s,
        expiredQty,
        available,
        isLowStock: available <= s.reorderLevel,
        bom: bomBySku[s.id] || [],
        estimatedBomUnitCostIdr: Math.round(
          (bomBySku[s.id] || []).reduce((sum, line) => sum + line.qtyPerUnit * line.unitCost, 0)
        ),
      };
    }),
    recentBatches: batches.map((b) => ({
      ...b,
      skuName: skuMap.get(b.skuId)?.name || b.skuId,
      shape: skuMap.get(b.skuId)?.shape || null,
      yieldRatePct:
        b.goodQty + b.defectQty > 0 ? Math.round((b.goodQty / (b.goodQty + b.defectQty)) * 1000) / 10 : 100,
    })),
  });
});

/** Layer 1: Log fluctuating raw material purchase -> updates WAC, purchase row, PURCHASE movement, and Finance Procurement. */
adminInventoryRoutes.post('/raw-materials/purchase', async (c) => {
  const db = getDb(c.env.DB);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const rawMaterialId = trimmedString(body.rawMaterialId);
  const supplier = trimmedString(body.supplier);
  const qtyPurchased = body.qtyPurchased;
  const totalCostIdr = body.totalCostIdr;

  if (!rawMaterialId || !supplier) {
    return c.json({ error: 'Raw material, supplier, quantity, and total cost are required.' }, 400);
  }
  if (!isInteger(qtyPurchased) || qtyPurchased <= 0 || !isInteger(totalCostIdr) || totalCostIdr <= 0) {
    return c.json({ error: 'Quantity purchased and total cost must be positive whole numbers.' }, 400);
  }

  const expiryOverride = readExpiryOverride(body.expiryDate);
  if (!expiryOverride.ok) {
    return c.json({ error: 'Expiry date must be a valid date in YYYY-MM-DD format.' }, 400);
  }

  const found = await db.select().from(rawMaterials).where(eq(rawMaterials.id, rawMaterialId));
  const rm = found[0];
  if (!rm) return c.json({ error: 'Raw material not found.' }, 404);

  const expiryDate = resolveExpiryDate(expiryOverride.value, rm.shelfLifeDays ?? null, todayWita());

  const unitCostIdr = Math.round((totalCostIdr / qtyPurchased) * 10) / 10;
  const nextWac = Math.round(
    calcWeightedAverageCost(rm.stockQty, rm.weightedAvgCost, qtyPurchased, totalCostIdr) * 10
  ) / 10;
  const nextStockQty = rm.stockQty + qtyPurchased;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
  const ts = nowIso();
  const purchaseId = uid('pur');
  const movementId = uid('mov');

  await db.batch([
    db
      .update(rawMaterials)
      .set({
        stockQty: nextStockQty,
        prevUnitCost: rm.lastUnitCost,
        lastUnitCost: unitCostIdr,
        weightedAvgCost: nextWac,
        updatedAt: ts,
      })
      .where(eq(rawMaterials.id, rm.id)),
    db.insert(rawMaterialPurchases).values({
      id: purchaseId,
      rawMaterialId: rm.id,
      supplier,
      qtyPurchased,
      totalCostIdr,
      unitCostIdr,
      note,
      expiryDate,
      remainingQty: qtyPurchased,
      createdAt: ts,
    }),
    db.insert(financeEntries).values({
      id: uid('fin'),
      entryType: 'PROCUREMENT',
      direction: 'OUTFLOW',
      amountIdr: totalCostIdr,
      referenceType: 'purchase',
      referenceId: purchaseId,
      category: 'Raw Materials',
      description: `${rm.name} (${qtyPurchased}${rm.unit}) from ${supplier}`,
      createdAt: ts,
    }),
    db.insert(stockMovements).values({
      id: movementId,
      skuId: null,
      rawMaterialId: rm.id,
      movementType: 'PURCHASE',
      qtyDeltaOnHand: qtyPurchased,
      qtyDeltaReserved: 0,
      unitCostIdr: Math.round(unitCostIdr),
      referenceType: 'purchase',
      referenceId: purchaseId,
      note: `Purchased ${qtyPurchased}${rm.unit} ${rm.name} from ${supplier}`,
      createdAt: ts,
    }),
  ]);

  return c.json(
    {
      ok: true,
      purchaseId,
      movementId,
      newWeightedAvgCost: nextWac,
      unitCostIdr,
      newStockQty: nextStockQty,
      expiryDate,
      remainingQty: qtyPurchased,
    },
    201
  );
});

interface RawLotPlanRow {
  id: string;
  rawMaterialId: string;
  qtyPurchased: number;
  remainingQty: number;
  expiryDate: string | null;
  createdAt: string;
}

async function readRawLotRows(db: DB, rmIds: string[]): Promise<RawLotPlanRow[]> {
  return db
    .select({
      id: rawMaterialPurchases.id,
      rawMaterialId: rawMaterialPurchases.rawMaterialId,
      qtyPurchased: rawMaterialPurchases.qtyPurchased,
      remainingQty: rawMaterialPurchases.remainingQty,
      expiryDate: rawMaterialPurchases.expiryDate,
      createdAt: rawMaterialPurchases.createdAt,
    })
    .from(rawMaterialPurchases)
    .where(inArray(rawMaterialPurchases.rawMaterialId, rmIds));
}

/**
 * Plans a production batch's raw-material lots in FEFO order from the current lot rows.
 * Refuses when usable lots fall short (naming expired stock when present) or when a raw
 * material's stock total no longer covers the batch, so nothing is written for an impossible batch.
 */
async function planRawLots(
  db: DB,
  rawUsage: Map<string, number>,
  rawMap: Map<string, typeof rawMaterials.$inferSelect>,
  rmIds: string[],
  today: string
): Promise<
  | {
      ok: true;
      rawPlan: Map<string, Array<{ lotId: string; take: number }>>;
      stockSnapshot: Map<string, typeof rawMaterials.$inferSelect>;
    }
  | { ok: false; status: 400 | 409; error: string }
> {
  const [freshRaw, lotRows] = await Promise.all([
    db
      .select()
      .from(rawMaterials)
      .where(inArray(rawMaterials.id, rmIds)),
    readRawLotRows(db, rmIds),
  ]);
  // Current row for every used raw material, falling back to the one already loaded.
  const stockSnapshot = new Map(rawMap);
  for (const rm of freshRaw) stockSnapshot.set(rm.id, rm);

  const lotsByRaw = new Map<string, RawLot[]>();
  for (const r of lotRows) {
    const list = lotsByRaw.get(r.rawMaterialId) ?? [];
    list.push({
      id: r.id,
      rawMaterialId: r.rawMaterialId,
      qty: r.qtyPurchased,
      remainingQty: r.remainingQty,
      expiryDate: r.expiryDate,
      createdAt: r.createdAt,
    });
    lotsByRaw.set(r.rawMaterialId, list);
  }
  const plan = planRawConsumption(
    rawUsage,
    new Map(Array.from(stockSnapshot.values()).map((r) => [r.id, { name: r.name, unit: r.unit }])),
    lotsByRaw,
    today
  );
  if (plan.shortages.length > 0) {
    return { ok: false, status: 400, error: formatRawShortage(plan.shortages[0]) };
  }
  for (const [rmId, usedQty] of rawUsage.entries()) {
    const rm = stockSnapshot.get(rmId)!;
    if (rm.stockQty < usedQty) {
      return {
        ok: false,
        status: 409,
        error: `Stock changed while recording this batch. Please try again. (${rm.name}: need ${usedQty}${rm.unit}, have ${rm.stockQty}${rm.unit})`,
      };
    }
  }
  return { ok: true, rawPlan: plan.allocations, stockSnapshot };
}

/** Layer 1 -> Layer 2: Log Molded Praline Production Batch OR Yield-Stable Production/Restock. */
adminInventoryRoutes.post('/batches', async (c) => {
  const db = getDb(c.env.DB);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const skuId = trimmedString(body.skuId);
  if (!skuId) {
    return c.json({ error: 'SKU and positive good quantity are required.' }, 400);
  }
  if (typeof body.batchType !== 'string' || !(BATCH_TYPES as readonly string[]).includes(body.batchType)) {
    return c.json({ error: 'Batch type must be molded_praline, stable_production, or supplier_restock.' }, 400);
  }
  const batchType = body.batchType as BatchType;

  if (!isInteger(body.goodQty) || body.goodQty < 1) {
    return c.json({ error: 'Good quantity must be a whole number of at least 1.' }, 400);
  }
  const goodQty = body.goodQty;

  const rawDefectQty = body.defectQty === undefined || body.defectQty === null ? 0 : body.defectQty;
  if (!isInteger(rawDefectQty) || rawDefectQty < 0) {
    return c.json({ error: 'Defect quantity must be a whole number of zero or more.' }, 400);
  }
  const defectQty = rawDefectQty;

  if (batchType !== 'molded_praline' && defectQty > 0) {
    return c.json({ error: 'Defect quantity is only valid for molded_praline batches.' }, 400);
  }

  const expiryOverride = readExpiryOverride(body.expiryDate);
  if (!expiryOverride.ok) {
    return c.json({ error: 'Expiry date must be a valid date in YYYY-MM-DD format.' }, 400);
  }

  let overrideTotal: number | null = null;
  if (body.totalMaterialCostIdr !== undefined && body.totalMaterialCostIdr !== null) {
    if (!isFiniteNumber(body.totalMaterialCostIdr) || body.totalMaterialCostIdr <= 0) {
      return c.json({ error: 'Material cost override must be a positive number.' }, 400);
    }
    overrideTotal = Math.round(body.totalMaterialCostIdr);
    if (overrideTotal <= 0) {
      return c.json({ error: 'Material cost override must be a positive number.' }, 400);
    }
  }

  const skuRows = await db.select().from(skus).where(eq(skus.id, skuId));
  const sku = skuRows[0];
  if (!sku) return c.json({ error: 'SKU not found.' }, 404);

  const expiryDate = resolveExpiryDate(expiryOverride.value, sku.shelfLifeDays ?? null, todayWita());

  let theoreticalQty = goodQty + defectQty;
  let moldsUsed: number | null = null;
  if (batchType === 'molded_praline') {
    if (sku.isMolded !== 1 || !sku.shape) {
      return c.json({ error: 'Molded praline batches require a molded praline SKU.' }, 400);
    }
    const moldRows = await db.select().from(moldProfiles).where(eq(moldProfiles.shape, sku.shape));
    const mold = moldRows[0];
    if (!mold) {
      return c.json({ error: `No mold profile found for shape ${sku.shape}.` });
    }
    const cap = mold.cavitiesPerMold;
    if (body.moldsUsed === undefined) {
      moldsUsed = Math.max(1, Math.ceil((goodQty + defectQty) / cap));
    } else {
      if (!isInteger(body.moldsUsed) || body.moldsUsed < 1) {
        return c.json({ error: 'Molds used must be a whole number of at least 1.' }, 400);
      }
      moldsUsed = body.moldsUsed;
    }
    theoreticalQty = moldsUsed * cap;
  } else if (sku.isMolded === 1) {
    return c.json({ error: 'Molded praline SKUs must use batch type molded_praline.' }, 400);
  }

  // Compute BOM raw material cost and aggregate raw usage per ingredient
  const recipes = await db.select().from(skuRecipes).where(eq(skuRecipes.skuId, sku.id));
  const allRaw = await db.select().from(rawMaterials);
  const rawMap = new Map(allRaw.map((r) => [r.id, r]));

  let bomEstimatedCost = 0;
  for (const r of recipes) {
    const rm = rawMap.get(r.rawMaterialId);
    if (rm) bomEstimatedCost += r.qtyPerUnit * theoreticalQty * rm.weightedAvgCost;
  }
  const totalMaterialCostIdr =
    overrideTotal ??
    Math.round(bomEstimatedCost > 0 ? bomEstimatedCost : goodQty * (sku.movingAvgCostIdr || 7000));

  const deductRaw = body.deductRawMaterials !== false && batchType !== 'supplier_restock' && recipes.length > 0;
  const rawUsage = new Map<string, number>();
  if (deductRaw) {
    for (const r of recipes) {
      const rm = rawMap.get(r.rawMaterialId);
      if (!rm) continue;
      const usedQty = Math.round(r.qtyPerUnit * theoreticalQty);
      if (usedQty <= 0) continue;
      rawUsage.set(rm.id, (rawUsage.get(rm.id) || 0) + usedQty);
    }
  }

  const stockTotal = sku.onHand;
  const skuWac = sku.movingAvgCostIdr;
  // Plan FEFO lot consumption before any write: earliest unexpired lot first, expired lots skipped
  // and counted for the shortage message, lots without an expiry date used last.
  // The plan, the writes and the conditional lot updates are built from the same raw stock and lot
  // rows, so a conflict retry rebuilds all of them from a fresh read.
  type RawLotPlan = Map<string, Array<{ lotId: string; take: number }>>;
  const rmIds = Array.from(rawUsage.keys());
  let rawPlan: RawLotPlan = new Map();
  let stockSnapshot = rawMap;
  if (deductRaw && rawUsage.size > 0) {
    const planned = await planRawLots(db, rawUsage, rawMap, rmIds, todayWita());
    if (!planned.ok) return c.json({ error: planned.error }, planned.status);
    rawPlan = planned.rawPlan;
    stockSnapshot = planned.stockSnapshot;
  }

  const costing = calcMoldBatchCosting(totalMaterialCostIdr, goodQty, defectQty);

  const ts = nowIso();
  const batchId = `BATCH-${ts.slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
  const defectReasonInput = typeof body.defectReason === 'string' ? body.defectReason.trim().slice(0, 80) : '';
  const defectReason = defectQty > 0 ? defectReasonInput || 'cracked_shell' : null;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';

  const buildWrites = (
    plan: RawLotPlan,
    stock: Map<string, typeof rawMaterials.$inferSelect>
  ): {
    writes: BatchQuery[];
    lotDeductions: Array<{ lotId: string; take: number }>;
    lotWriteStart: number;
  } => {
    // All writes are produced as drizzle Query objects so they can be executed inside a single
    // D1 batch (db.batch). D1 does not support SQL BEGIN/SAVEPOINT transactions via the Drizzle
    // transaction API, so db.batch is used instead — it is atomic: every statement persists or
    // none do. A conditional lot update that touches no row (meta.changes !== 1) means a
    // concurrent change invalidated the plan; without concurrency the plan is built from current
    // rows so every conditional update matches.
    const rawStockWrites: BatchQuery[] = [];
    const lotWrites: BatchQuery[] = [];
    const lotDeductions: Array<{ lotId: string; take: number }> = [];
    if (deductRaw) {
      for (const [rmId, usedQty] of rawUsage.entries()) {
        const rm = stock.get(rmId)!;
        rawStockWrites.push(
          db
            .update(rawMaterials)
            .set({ stockQty: Math.max(0, rm.stockQty - usedQty), updatedAt: ts })
            .where(eq(rawMaterials.id, rmId))
        );
        for (const { lotId, take } of plan.get(rmId) ?? []) {
          lotDeductions.push({ lotId, take });
          lotWrites.push(
            db
              .update(rawMaterialPurchases)
              .set({ remainingQty: sql`remaining_qty - ${take}` })
              .where(
                and(
                  eq(rawMaterialPurchases.id, lotId),
                  sql`remaining_qty >= ${take}`
                )
              )
          );
        }
      }
    }
    const writes: BatchQuery[] = [...rawStockWrites, ...lotWrites];
    const lotWriteStart = rawStockWrites.length;

    // Update Layer 2 Finished Good SKU stock & moving avg cost
    writes.push(
      db
        .update(skus)
        .set({
          onHand: stockTotal + goodQty,
          movingAvgCostIdr: Math.round(calcWeightedAverageCost(stockTotal, skuWac, goodQty, totalMaterialCostIdr)),
          updatedAt: ts,
        })
        .where(eq(skus.id, sku.id))
    );

    writes.push(
      db.insert(productionBatches).values({
        id: batchId,
        skuId: sku.id,
        batchType,
        moldsUsed,
        theoreticalQty,
        goodQty,
        defectQty,
        defectReason,
        totalMaterialCostIdr,
        effectiveUnitCostIdr: costing.effectiveUnitCostIdr,
        defectCostIdr: costing.defectCostIdr,
        note,
        expiryDate,
        remainingQty: goodQty,
        createdAt: ts,
      })
    );

    writes.push(
      db.insert(stockMovements).values({
        id: uid('mov'),
        skuId: sku.id,
        rawMaterialId: null,
        movementType: batchType === 'supplier_restock' ? 'RESTOCK_IN' : 'PRODUCTION_IN',
        qtyDeltaOnHand: goodQty,
        qtyDeltaReserved: 0,
        unitCostIdr: costing.effectiveUnitCostIdr,
        referenceType: 'batch',
        referenceId: batchId,
        note:
          moldsUsed != null
            ? `${moldsUsed} molds (${theoreticalQty} theoretical) to ${goodQty} good / ${defectQty} defect`
            : `${batchType === 'supplier_restock' ? 'Supplier restock' : 'Yield-stable batch'} (+${goodQty})`,
        createdAt: ts,
      })
    );

    if (defectQty > 0) {
      writes.push(
        db.insert(stockMovements).values({
          id: uid('mov'),
          skuId: sku.id,
          rawMaterialId: null,
          movementType: 'PRODUCTION_DEFECT',
          qtyDeltaOnHand: 0,
          qtyDeltaReserved: 0,
          unitCostIdr: Math.round(costing.defectCostIdr / defectQty),
          referenceType: 'batch',
          referenceId: batchId,
          note: `${defectQty} defective pcs (${defectReason}) rejected; defect loss Rp ${costing.defectCostIdr.toLocaleString('id-ID')}`,
          createdAt: ts,
        })
      );
    }

    if (costing.defectCostIdr > 0) {
      writes.push(
        db.insert(financeEntries).values({
          id: uid('fin'),
          entryType: 'DEFECT_LOSS',
          direction: 'COST_ALLOCATION',
          amountIdr: costing.defectCostIdr,
          referenceType: 'batch',
          referenceId: batchId,
          category: 'Kitchen Yield Loss',
          description: `${sku.name}: ${defectQty} defective pcs (${defectReason}) in ${batchId}`,
          createdAt: ts,
        })
      );
    }

    if (batchType === 'supplier_restock') {
      writes.push(
        db.insert(financeEntries).values({
          id: uid('fin'),
          entryType: 'PROCUREMENT',
          direction: 'OUTFLOW',
          amountIdr: totalMaterialCostIdr,
          referenceType: 'batch',
          referenceId: batchId,
          category: 'Packaging & Topper Restock',
          description: `Restocked ${goodQty}x ${sku.name} (${batchId})`,
          createdAt: ts,
        })
      );
    }

    return { writes, lotDeductions, lotWriteStart };
  };

  // All writes for a production batch are executed inside a single D1 batch: the raw lot
  // decrements, the raw-material stock deduction, the SKU on-hand and moving-average cost update,
  // the batch row, the stock movements and the finance entries are written together or not at all.
  // D1 batches are atomic: either every statement persists or none do. A conditional lot
  // decrement that touches no row (meta.changes !== 1) means a concurrent change invalidated
  // the plan; without concurrency the plan is built from current rows so every conditional
  // update matches. The batch is executed once — there is no retry, because D1 does not
  // support SQL BEGIN/SAVEPOINT transactions via the Drizzle transaction API.
  const { writes, lotDeductions, lotWriteStart } = buildWrites(rawPlan, stockSnapshot);
  const results = await db.batch(writes as [BatchQuery, ...BatchQuery[]]);
  const missedLot = lotDeductions.some(
    (_, i) => results[lotWriteStart + i]?.meta?.changes !== 1
  );
  if (missedLot) {
    return c.json({ error: 'Stock changed while recording this batch. Please try again.' }, 409);
  }

  return c.json(
    {
      ok: true,
      batchId,
      effectiveUnitCostIdr: costing.effectiveUnitCostIdr,
      defectCostIdr: costing.defectCostIdr,
      yieldRatePct: costing.yieldRatePct,
      newSkuMovingAvgCostIdr: Math.round(calcWeightedAverageCost(stockTotal, skuWac, goodQty, totalMaterialCostIdr)),
      expiryDate,
      remainingQty: goodQty,
    },
    201
  );
});

/** Log Spoilage / Wastage or manual stock adjustment on Finished Goods. */
adminInventoryRoutes.post('/adjustments', async (c) => {
  const db = getDb(c.env.DB);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const skuId = trimmedString(body.skuId);
  if (!skuId || body.qtyDelta === undefined || body.qtyDelta === null) {
    return c.json({ error: 'SKU and non-zero quantity delta are required.' }, 400);
  }
  if (typeof body.type !== 'string' || !(ADJUSTMENT_TYPES as readonly string[]).includes(body.type)) {
    return c.json({ error: 'Adjustment type must be SPOILAGE or ADJUSTMENT.' }, 400);
  }
  const adjustmentType = body.type as AdjustmentType;
  if (!isInteger(body.qtyDelta) || body.qtyDelta === 0) {
    return c.json({ error: 'Quantity delta must be a non-zero whole number.' }, 400);
  }
  const qtyDelta = body.qtyDelta;

  const skuRows = await db.select().from(skus).where(eq(skus.id, skuId));
  const sku = skuRows[0];
  if (!sku) return c.json({ error: 'SKU not found.' }, 404);

  const requestedDelta = adjustmentType === 'SPOILAGE' ? -Math.abs(qtyDelta) : qtyDelta;
  const nextOnHand = Math.max(sku.reserved, sku.onHand + requestedDelta);
  const actualDelta = nextOnHand - sku.onHand;
  if (actualDelta === 0) {
    return c.json(
      {
        error:
          adjustmentType === 'SPOILAGE'
            ? 'No stock can be written off: available quantity is already zero.'
            : 'Adjustment has no effect: on-hand cannot go below the reserved quantity.',
      },
      400
    );
  }

  const ts = nowIso();
  const movId = uid('mov');
  const noteInput = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
  const note =
    noteInput ||
    (adjustmentType === 'SPOILAGE' ? 'Spoilage / melted / expired write-off' : 'Manual count adjustment');

  const writes: BatchQuery[] = [
    db.update(skus).set({ onHand: nextOnHand, updatedAt: ts }).where(eq(skus.id, sku.id)),
    db.insert(stockMovements).values({
      id: movId,
      skuId: sku.id,
      rawMaterialId: null,
      movementType: adjustmentType,
      qtyDeltaOnHand: actualDelta,
      qtyDeltaReserved: 0,
      unitCostIdr: sku.movingAvgCostIdr,
      referenceType: 'manual',
      referenceId: movId,
      note,
      createdAt: ts,
    }),
  ];

  if (adjustmentType === 'SPOILAGE' && actualDelta < 0) {
    writes.push(
      db.insert(financeEntries).values({
        id: uid('fin'),
        entryType: 'SPOILAGE_LOSS',
        direction: 'OUTFLOW',
        amountIdr: Math.abs(actualDelta) * sku.movingAvgCostIdr,
        referenceType: 'manual',
        referenceId: movId,
        category: 'Inventory Spoilage',
        description: `Spoilage write-off: ${Math.abs(actualDelta)}x ${sku.name} - ${noteInput || 'Chiller/shelf expiry'}`,
        createdAt: ts,
      })
    );
  }

  await db.batch(writes as [BatchQuery, ...BatchQuery[]]);

  return c.json({ ok: true, newOnHand: nextOnHand, actualDelta, movementId: movId });
});

/** Update mold capacity per praline shape. */
adminInventoryRoutes.patch('/molds/:shape', async (c) => {
  const db = getDb(c.env.DB);
  const shape = c.req.param('shape');
  const body = await readJsonObject(c);
  const cavitiesPerMold = body?.cavitiesPerMold;
  if (!isInteger(cavitiesPerMold) || cavitiesPerMold < 6 || cavitiesPerMold > 60) {
    return c.json({ error: 'Cavities per mold must be a whole number between 6 and 60.' }, 400);
  }

  const existing = await db.select().from(moldProfiles).where(eq(moldProfiles.shape, shape));
  if (!existing[0]) {
    return c.json({ error: 'Mold shape not found.' }, 404);
  }

  await db
    .update(moldProfiles)
    .set({ cavitiesPerMold, updatedAt: nowIso() })
    .where(eq(moldProfiles.shape, shape));
  return c.json({ ok: true, shape, cavitiesPerMold });
});

/** Immutable Stock Movement Ledger. */
adminInventoryRoutes.get('/movements', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const [moves, skuList, rawList] = await Promise.all([
    db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)).limit(150),
    db.select().from(skus),
    db.select().from(rawMaterials),
  ]);
  const skuMap = new Map(skuList.map((s) => [s.id, s]));
  const rawMap = new Map(rawList.map((r) => [r.id, r]));
  return c.json({
    movements: moves.map((m) => {
      const sku = m.skuId ? skuMap.get(m.skuId) : undefined;
      const rm = m.rawMaterialId ? rawMap.get(m.rawMaterialId) : undefined;
      return {
        ...m,
        skuName: sku?.name || rm?.name || m.skuId || m.rawMaterialId || '',
        skuType: sku?.skuType || (rm ? 'raw_material' : ''),
        rawMaterialName: rm?.name || null,
        rawMaterialUnit: rm?.unit || null,
      };
    }),
  });
});
