import { Hono } from 'hono';
import { Env, getDb } from '../../db/client';
import {
  boxTemplates,
  catalogPackages,
  financeEntries,
  orderItems,
  orderItemSlots,
  orders,
  productionBatches,
  rawMaterials,
  skus,
  topperPresets,
} from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { getExpiryAlerts } from '../../lib/expiry';
import { expireStalePendingOrders } from '../../lib/orderLifecycle';
import { requireAdmin } from './middleware';

export const adminAnalyticsRoutes = new Hono<{ Bindings: Env }>();
adminAnalyticsRoutes.use('*', requireAdmin);

const PAID_STATUSES = new Set(['PAID', 'PACKING', 'READY', 'COMPLETED']);
// PRD 5.1 gives the margin target as "e.g. < 45%"; the configured threshold is 48%.
// It is returned with the payload so the Overview label always matches the filter.
const MARGIN_PRESSURE_THRESHOLD_PCT = 48;

adminAnalyticsRoutes.get('/', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  await expireStalePendingOrders(c.env.DB, db);
  const range = c.req.query('range') || '30d';

  let cutoffIso = '1970-01-01T00:00:00.000Z';
  if (range === '7d') {
    cutoffIso = new Date(Date.now() - 7 * 86400_000).toISOString();
  } else if (range === '30d') {
    cutoffIso = new Date(Date.now() - 30 * 86400_000).toISOString();
  }

  const now = new Date();
  const [allOrders, allItems, allSlots, allSkus, allRaw, allBatches, allFin, allBoxes, allPackages, allToppers, expiryAlerts] = await Promise.all([
    db.select().from(orders),
    db.select().from(orderItems),
    db.select().from(orderItemSlots),
    db.select().from(skus),
    db.select().from(rawMaterials),
    db.select().from(productionBatches),
    db.select().from(financeEntries),
    db.select().from(boxTemplates),
    db.select().from(catalogPackages),
    db.select().from(topperPresets),
    getExpiryAlerts(db, 7, now),
  ]);

  const skuMap = new Map(allSkus.map((s) => [s.id, s]));
  const filteredOrders = allOrders.filter((o) => o.createdAt >= cutoffIso);
  const filteredOrderIds = new Set(filteredOrders.map((o) => o.id));
  const paidOrders = filteredOrders.filter((o) => PAID_STATUSES.has(o.status));
  const paidOrderIds = new Set(paidOrders.map((o) => o.id));

  const grossRevenueIdr = paidOrders.reduce((s, o) => s + o.subtotalIdr, 0);
  const deliveryRevenueIdr = paidOrders.reduce((s, o) => s + o.deliveryFeeIdr, 0);
  const totalCogsIdr = paidOrders.reduce((s, o) => s + o.totalCogsIdr, 0);
  const grossProfitIdr = grossRevenueIdr - totalCogsIdr;
  const grossMarginPct = grossRevenueIdr > 0 ? Math.round((grossProfitIdr / grossRevenueIdr) * 1000) / 10 : 0;

  const filteredFin = allFin.filter((f) => f.createdAt >= cutoffIso);
  const defectLossIdr = filteredFin.filter((f) => f.entryType === 'DEFECT_LOSS').reduce((s, f) => s + f.amountIdr, 0);
  const spoilageLossIdr = filteredFin.filter((f) => f.entryType === 'SPOILAGE_LOSS').reduce((s, f) => s + f.amountIdr, 0);
  const operatingExpensesIdr = filteredFin
    .filter((f) => f.entryType === 'OPERATING_EXPENSE' || f.entryType === 'DELIVERY_VARIANCE')
    .reduce((s, f) => s + f.amountIdr, 0);
  const procurementSpendIdr = filteredFin.filter((f) => f.entryType === 'PROCUREMENT').reduce((s, f) => s + f.amountIdr, 0);

  const netProfitIdr = grossProfitIdr - spoilageLossIdr - operatingExpensesIdr;

  const failedOrdersCount = filteredOrders.filter((o) => o.status === 'FAILED').length;
  const expiredOrdersCount = filteredOrders.filter((o) => o.status === 'EXPIRED').length;
  const pendingOrdersCount = filteredOrders.filter((o) => o.status === 'PENDING').length;
  const toPackCount = allOrders.filter((o) => o.status === 'PAID' || o.status === 'PACKING').length;
  const decidedAttempts = paidOrders.length + failedOrdersCount + expiredOrdersCount;
  const paymentConversionPct = decidedAttempts > 0 ? Math.round((paidOrders.length / decidedAttempts) * 1000) / 10 : 100;
  const avgOrderValueIdr = paidOrders.length > 0 ? Math.round(grossRevenueIdr / paidOrders.length) : 0;

  // Daily Revenue & Profit trend
  const dailyMap = new Map<string, { date: string; revenue: number; profit: number; orders: number }>();
  for (const o of paidOrders) {
    const day = o.createdAt.slice(0, 10);
    const cur = dailyMap.get(day) || { date: day, revenue: 0, profit: 0, orders: 0 };
    cur.revenue += o.subtotalIdr;
    cur.profit += o.subtotalIdr - o.totalCogsIdr;
    cur.orders += 1;
    dailyMap.set(day, cur);
  }
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Order Source Mix (Catalog Direct vs Catalog Swapped vs Full Custom) & Box Size Mix
  const sourceCounts: Record<string, { name: string; count: number; revenue: number }> = {
    catalog_direct: { name: 'Catalog Direct', count: 0, revenue: 0 },
    catalog_swapped: { name: 'Catalog Swapped', count: 0, revenue: 0 },
    full_custom: { name: 'Full Custom', count: 0, revenue: 0 },
  };
  const boxCounts = new Map<string, { name: string; count: number; revenue: number }>();
  const paidItemIds = new Set<string>();

  for (const it of allItems) {
    if (!paidOrderIds.has(it.orderId)) continue;
    paidItemIds.add(it.id);
    const src = sourceCounts[it.orderSource] || sourceCounts.full_custom;
    src.count += it.qty;
    src.revenue += it.unitPriceIdr * it.qty;

    const bKey = it.boxTemplateId || 'artisan-non-box';
    const bLabel = it.boxTemplateId ? it.boxTemplateId.toUpperCase() : 'Nama / Mendiant / Mix';
    const curB = boxCounts.get(bKey) || { name: bLabel, count: 0, revenue: 0 };
    curB.count += it.qty;
    curB.revenue += it.unitPriceIdr * it.qty;
    boxCounts.set(bKey, curB);
  }

  // Top Selling Praline Flavors
  const flavorSales = new Map<string, { skuId: string; name: string; line: string; qty: number }>();
  for (const sl of allSlots) {
    if (!paidItemIds.has(sl.orderItemId)) continue;
    const sku = skuMap.get(sl.skuId);
    if (!sku || (sku.skuType !== 'art_praline' && sku.skuType !== 'passion_praline')) continue;
    const cur = flavorSales.get(sku.id) || { skuId: sku.id, name: sku.name, line: sku.skuType, qty: 0 };
    cur.qty += sl.qty;
    flavorSales.set(sku.id, cur);
  }
  const topFlavors = Array.from(flavorSales.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 8);

  // Kitchen Yield & Defect Rate by Mold Shape
  const filteredBatches = allBatches.filter((b) => b.createdAt >= cutoffIso && b.batchType === 'molded_praline');
  let totalGood = 0;
  let totalDefect = 0;
  const shapeStats = new Map<string, { shape: string; good: number; defect: number; defectCostIdr: number }>();

  for (const b of filteredBatches) {
    totalGood += b.goodQty;
    totalDefect += b.defectQty;
    const sku = skuMap.get(b.skuId);
    const shape = sku?.shape || 'round';
    const cur = shapeStats.get(shape) || { shape, good: 0, defect: 0, defectCostIdr: 0 };
    cur.good += b.goodQty;
    cur.defect += b.defectQty;
    cur.defectCostIdr += b.defectCostIdr;
    shapeStats.set(shape, cur);
  }
  const kitchenYieldRatePct =
    totalGood + totalDefect > 0 ? Math.round((totalGood / (totalGood + totalDefect)) * 1000) / 10 : 100;

  const defectByShape = Array.from(shapeStats.values()).map((s) => ({
    shape: s.shape.charAt(0).toUpperCase() + s.shape.slice(1),
    good: s.good,
    defect: s.defect,
    defectRatePct: s.good + s.defect > 0 ? Math.round((s.defect / (s.good + s.defect)) * 1000) / 10 : 0,
    defectCostIdr: s.defectCostIdr,
  }));

  // Payment method & status breakdown
  const pmMap = new Map<string, { method: string; paid: number; failed: number }>();
  for (const o of filteredOrders) {
    if (!filteredOrderIds.has(o.id)) continue;
    const cur = pmMap.get(o.paymentMethod) || { method: o.paymentMethod.toUpperCase(), paid: 0, failed: 0 };
    if (PAID_STATUSES.has(o.status)) cur.paid += 1;
    else if (o.status === 'FAILED' || o.status === 'EXPIRED') cur.failed += 1;
    pmMap.set(o.paymentMethod, cur);
  }

  // Low Stock Alerts (Finished Goods + Raw Materials)
  const lowStockSkus = allSkus
    .filter((s) => s.isActive && s.onHand - s.reserved <= s.reorderLevel)
    .map((s) => ({
      id: s.id,
      name: s.name,
      category: s.skuType,
      available: Math.max(0, s.onHand - s.reserved),
      reorderLevel: s.reorderLevel,
    }));

  const lowStockRaw = allRaw
    .filter((r) => r.stockQty <= r.reorderLevel)
    .map((r) => ({
      id: r.id,
      name: r.name,
      category: 'raw_material',
      available: r.stockQty,
      unit: r.unit,
      reorderLevel: r.reorderLevel,
    }));

  // Dynamic Margin Pressure Alerts (compare current retail vs current live COGS)
  // Evaluates active box templates and active catalog packages; a package's
  // estimate mirrors the Catalog & Margins tab (box packaging + slot/component
  // SKUs) and adds the linked topper SKU when one is attached.
  const avgPralineCost =
    allSkus
      .filter((s) => s.skuType === 'art_praline')
      .reduce((sum, s, _, arr) => sum + s.movingAvgCostIdr / arr.length, 0) || 7200;
  const topperSkuByPreset = new Map(allToppers.map((t) => [t.id, t.skuId]));
  const marginPctOf = (priceIdr: number, estCogs: number) =>
    priceIdr > 0 ? Math.round(((priceIdr - estCogs) / priceIdr) * 1000) / 10 : 0;

  const boxMarginAlerts = allBoxes
    .filter((b) => b.isActive)
    .map((b) => {
      const slotCount = (JSON.parse(b.slotsJson) as unknown[]).length;
      const pkgCost = skuMap.get(b.packagingSkuId)?.movingAvgCostIdr || 26000;
      const topperCost = b.topperJson ? 10000 : 0;
      const estCogs = Math.round(slotCount * avgPralineCost + pkgCost + topperCost);
      return {
        kind: 'box' as const,
        boxId: b.id,
        boxName: b.name,
        priceIdr: b.priceIdr,
        estCogsIdr: estCogs,
        marginPct: marginPctOf(b.priceIdr, estCogs),
      };
    });

  const packageMarginAlerts = allPackages
    .filter((p) => p.isActive)
    .map((p) => {
      let estCogs = 0;
      if (p.defaultSlotsJson) {
        const box = p.boxTemplateId ? allBoxes.find((b) => b.id === p.boxTemplateId) : undefined;
        if (box) estCogs += skuMap.get(box.packagingSkuId)?.movingAvgCostIdr || 26000;
        const slots = JSON.parse(p.defaultSlotsJson) as string[];
        const counts = new Map<string, number>();
        for (const sid of slots) counts.set(sid, (counts.get(sid) || 0) + 1);
        for (const [sid, qty] of counts) {
          const sku = skuMap.get(sid);
          if (sku) estCogs += sku.movingAvgCostIdr * qty;
        }
      } else if (p.fixedComponentsJson) {
        const comps = JSON.parse(p.fixedComponentsJson) as Array<{ skuId: string; qty: number }>;
        for (const comp of comps) {
          const sku = skuMap.get(comp.skuId);
          if (sku) estCogs += sku.movingAvgCostIdr * comp.qty;
        }
      }
      if (p.topperId) {
        const topperSkuId = topperSkuByPreset.get(p.topperId) || `topper-${p.topperId}`;
        estCogs += skuMap.get(topperSkuId)?.movingAvgCostIdr || 0;
      }
      estCogs = Math.round(estCogs);
      return {
        kind: 'package' as const,
        boxId: p.id,
        boxName: p.name,
        priceIdr: p.priceIdr,
        estCogsIdr: estCogs,
        marginPct: marginPctOf(p.priceIdr, estCogs),
      };
    });

  const marginPressureAlerts = [...boxMarginAlerts, ...packageMarginAlerts]
    .filter((m) => m.marginPct < MARGIN_PRESSURE_THRESHOLD_PCT)
    .sort((a, b) => a.marginPct - b.marginPct);

  // Paid orders waiting for the kitchen to start packing (oldest first)
  const awaitingPacking = allOrders
    .filter((o) => o.status === 'PAID')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      customerName: o.customerName,
      totalIdr: o.totalIdr,
      createdAt: o.createdAt,
    }));

  return c.json({
    range,
    marginPressureThresholdPct: MARGIN_PRESSURE_THRESHOLD_PCT,
    kpis: {
      grossRevenueIdr,
      deliveryRevenueIdr,
      totalCogsIdr,
      grossProfitIdr,
      grossMarginPct,
      defectLossIdr,
      spoilageLossIdr,
      operatingExpensesIdr,
      procurementSpendIdr,
      netProfitIdr,
      paidOrdersCount: paidOrders.length,
      failedOrdersCount,
      expiredOrdersCount,
      pendingOrdersCount,
      toPackCount,
      paymentConversionPct,
      avgOrderValueIdr,
      kitchenYieldRatePct,
    },
    dailySeries,
    topFlavors,
    orderSourceMix: Object.values(sourceCounts),
    boxSizeMix: Array.from(boxCounts.values()).sort((a, b) => b.revenue - a.revenue),
    defectByShape,
    paymentMethodMix: Array.from(pmMap.values()),
    alerts: {
      lowStockSkus,
      lowStockSkusCount: lowStockSkus.length,
      lowStockRaw,
      lowStockRawCount: lowStockRaw.length,
      marginPressureAlerts,
      awaitingPacking,
      expiry: expiryAlerts,
    },
  });
});
