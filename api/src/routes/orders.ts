import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { Env, getDb, nowIso, uid } from '../db/client';
import {
  boxTemplates,
  catalogPackages,
  deliverySettings,
  financeEntries,
  orderItems,
  orderItemSlots,
  orders,
  skus,
  topperPresets,
} from '../db/schema';
import { ensureSeeded } from '../db/seed';
import { atomicReserveStock, commitReservedStock, releaseReservedStock, SkuRequirement } from '../lib/inventory';
import { expirePendingOrder, expireStalePendingOrders } from '../lib/orderLifecycle';
import { computeShippingQuotes } from '../lib/shipping';

export const orderRoutes = new Hono<{ Bindings: Env }>();

interface CartItemInput {
  orderSource: 'catalog_direct' | 'catalog_swapped' | 'full_custom';
  catalogPackageId?: string | null;
  boxTemplateId?: string | null;
  themeId?: string | null;
  topperId?: string | null;
  topperText?: string | null;
  giftNote?: string | null;
  title?: string;
  qty?: number;
  slots?: Array<string | null>; // praline SKU ids for customizable box
  mendiantSlots?: Array<string | null>;
  namaSections?: Array<string | null>;
  selectedOptionId?: string | null; // e.g., Nama flavour / cognac
}

interface CheckoutInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryMethod: 'gosend_instant' | 'gosend_sameday' | 'arrange_own_gosend' | 'self_pickup';
  deliveryAreaId?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryAddress?: string;
  deliveryDate: string;
  deliveryTimeSlot: string;
  paymentMethod: 'qris' | 'va_bca' | 'va_mandiri' | 'ewallet';
  items: CartItemInput[];
}

function generateOrderCode(): string {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `LA-${ymd}-${rand}`;
}

orderRoutes.post('/', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const body = await c.req.json<CheckoutInput>();

  if (!body.customerName?.trim() || !body.customerPhone?.trim()) {
    return c.json({ error: 'Customer name and WhatsApp number are required.' }, 400);
  }
  if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: 'Your cart is empty.' }, 400);
  }
  if (!body.deliveryDate || !body.deliveryTimeSlot) {
    return c.json({ error: 'Please choose a delivery/pickup date and time slot (09:00 to 19:00 WITA).' }, 400);
  }

  const [allBoxes, allPackages, allToppers, delSettingsRows] = await Promise.all([
    db.select().from(boxTemplates),
    db.select().from(catalogPackages),
    db.select().from(topperPresets),
    db.select().from(deliverySettings).limit(1),
  ]);

  const boxMap = new Map(allBoxes.map((b) => [b.id, b]));
  const pkgMap = new Map(allPackages.map((p) => [p.id, p]));
  const topperMap = new Map(allToppers.map((t) => [t.id, t]));
  const delSettings = delSettingsRows[0];

  // Calculate shipping quote server-side so price cannot be tampered
  const quote = computeShippingQuotes(delSettings, {
    areaId: body.deliveryAreaId,
    lat: body.deliveryLat,
    lng: body.deliveryLng,
    isScheduled: true,
  });
  const chosenShipping = quote.options.find((o) => o.method === body.deliveryMethod);
  if (!chosenShipping || !chosenShipping.available) {
    return c.json({ error: 'Selected delivery method is not available for this area.' }, 400);
  }

  // Expand all cart items into exact SKU requirements & verified prices
  const orderCode = generateOrderCode();
  const globalReqs: SkuRequirement[] = [];
  const preparedItems: Array<{
    item: CartItemInput;
    qty: number;
    title: string;
    unitPriceIdr: number;
    perUnitSlots: Array<{ slotIndex: number | null; skuId: string; qty: number }>;
    designPayloadJson: string | null;
  }> = [];

  let subtotalIdr = 0;

  for (const item of body.items) {
    const qty = Math.max(1, Math.min(20, Math.floor(item.qty || 1)));
    const perUnitSlots: Array<{ slotIndex: number | null; skuId: string; qty: number }> = [];
    let unitPriceIdr = 0;
    let title = item.title || 'Louis-Aline Chocolate Box';
    let designPayloadJson: string | null = null;

    if (item.boxTemplateId) {
      const box = boxMap.get(item.boxTemplateId);
      if (!box) return c.json({ error: `Invalid box template: ${item.boxTemplateId}` }, 400);
      const pkg = item.catalogPackageId ? pkgMap.get(item.catalogPackageId) : null;
      unitPriceIdr = pkg && pkg.boxTemplateId === box.id ? pkg.priceIdr : box.priceIdr;
      title =
        item.title ||
        (pkg
          ? item.orderSource === 'catalog_swapped'
            ? `${pkg.name} (Custom Swapped)`
            : pkg.name
          : `Custom ${box.name}`);

      // Consume box packaging
      perUnitSlots.push({ slotIndex: null, skuId: box.packagingSkuId, qty: 1 });

      // Consume topper if selected
      if (item.topperId && item.topperId !== 'none') {
        const topper = topperMap.get(item.topperId);
        if (topper?.skuId) {
          perUnitSlots.push({ slotIndex: null, skuId: topper.skuId, qty: 1 });
        }
      }

      // Consume praline cavities
      const expectedCount = (JSON.parse(box.slotsJson) as unknown[]).length;
      const slots = item.slots || (pkg?.defaultSlotsJson ? (JSON.parse(pkg.defaultSlotsJson) as string[]) : []);
      const filled = slots.filter((s): s is string => Boolean(s));
      if (filled.length < expectedCount) {
        return c.json(
          { error: `${title} has ${expectedCount - filled.length} empty slot(s). Please fill all cavities.` },
          400
        );
      }
      slots.forEach((skuId, idx) => {
        if (skuId) perUnitSlots.push({ slotIndex: idx, skuId, qty: 1 });
      });

      designPayloadJson = JSON.stringify({
        boxId: box.id,
        theme: item.themeId || 'classic',
        topper: item.topperId || 'none',
        topperText: item.topperText || '',
        message: item.giftNote || '',
        slots,
      });
    } else if (item.catalogPackageId) {
      // Standard product (Mendiants, Nama) or Combo Box (Mixed Pralines & Mendiants)
      const pkg = pkgMap.get(item.catalogPackageId);
      if (!pkg) return c.json({ error: `Unknown catalog item: ${item.catalogPackageId}` }, 400);
      unitPriceIdr = pkg.priceIdr;
      title = item.title?.trim() || pkg.name;

      const options = pkg.optionsJson
        ? (JSON.parse(pkg.optionsJson) as Array<{ id: string; label: string; upchargeIdr: number; skuId: string }>)
        : null;

      if (
        (item.catalogPackageId === 'mendiant-assorted-10' ||
          item.catalogPackageId === 'mendiant-dark-milk-10') &&
        Array.isArray(item.mendiantSlots) &&
        item.mendiantSlots.length > 0
      ) {
        if (
          item.mendiantSlots.length !== 10 ||
          !item.mendiantSlots.every((s): s is string => typeof s === 'string' && s.startsWith('mendiant-'))
        ) {
          return c.json(
            { error: `${title} requires exactly 10 valid mendiant coin selections.` },
            400
          );
        }
        unitPriceIdr = pkg.priceIdr;
        perUnitSlots.push({ slotIndex: null, skuId: 'box-p10', qty: 1 });
        item.mendiantSlots.forEach((skuId, idx) => {
          perUnitSlots.push({ slotIndex: idx, skuId, qty: 1 });
        });
        designPayloadJson = JSON.stringify({
          mode: 'mendiant_custom',
          mendiantSlots: item.mendiantSlots,
          message: item.giftNote || '',
        });
      } else if (
        item.catalogPackageId === 'mixed-pralines-mendiants' &&
        Array.isArray(item.slots) &&
        item.slots.length > 0
      ) {
        if (
          item.slots.length !== 16 ||
          !item.slots.every((s): s is string => typeof s === 'string' && s.trim().length > 0)
        ) {
          return c.json(
            { error: `${title} requires exactly 16 praline selections.` },
            400
          );
        }
        unitPriceIdr = pkg.priceIdr;
        perUnitSlots.push({ slotIndex: null, skuId: 'box-p24', qty: 1 });
        item.slots.forEach((skuId, idx) => {
          perUnitSlots.push({ slotIndex: idx, skuId, qty: 1 });
        });
        if (Array.isArray(item.mendiantSlots) && item.mendiantSlots.length > 0) {
          if (
            item.mendiantSlots.length !== 8 ||
            !item.mendiantSlots.every((s): s is string => typeof s === 'string' && s.startsWith('mendiant-'))
          ) {
            return c.json(
              { error: `${title} requires exactly 8 valid mendiant coin selections.` },
              400
            );
          }
          item.mendiantSlots.forEach((skuId, idx) => {
            perUnitSlots.push({ slotIndex: 16 + idx, skuId, qty: 1 });
          });
        } else {
          perUnitSlots.push({ slotIndex: null, skuId: 'mendiant-coin', qty: 8 });
        }
        designPayloadJson = JSON.stringify({
          mode: 'mix_hamper',
          slots: item.slots,
          mendiantSlots: item.mendiantSlots || null,
          message: item.giftNote || '',
        });
      } else if (
        (item.catalogPackageId === 'nama-signature' ||
          item.catalogPackageId === 'nama-5-flavours') &&
        Array.isArray(item.namaSections) &&
        item.namaSections.length > 0
      ) {
        const ALLOWED_NAMA = new Set([
          'raw-dark',
          'matcha',
          'salted-caramel',
          'hazelnut',
          'coffee',
          'cognac',
        ]);
        const validSplit =
          item.namaSections.length === 1 ||
          item.namaSections.length === 2 ||
          item.namaSections.length === 5;
        if (
          !validSplit ||
          !item.namaSections.every((s): s is string => typeof s === 'string' && ALLOWED_NAMA.has(s))
        ) {
          return c.json(
            { error: `${title} requires 1, 2, or 5 valid nama flavour selections.` },
            400
          );
        }
        const base = item.namaSections.length === 5 ? 250000 : 230000;
        const hasCognac = item.namaSections.includes('cognac');
        unitPriceIdr = base + (hasCognac ? 50000 : 0);
        const skuId = hasCognac
          ? 'nama-cognac-box'
          : item.namaSections.length === 5
            ? 'nama-5-flavours-box'
            : 'nama-signature-box';
        perUnitSlots.push({ slotIndex: null, skuId, qty: 1 });
        designPayloadJson = JSON.stringify({
          mode: 'nama_custom',
          grid: '5x10',
          split: item.namaSections.length,
          sections: item.namaSections,
          hasCognac,
          message: item.giftNote || '',
        });
      } else if (options && options.length > 0) {
        const chosenOpt = options.find((o) => o.id === item.selectedOptionId) || options[0];
        unitPriceIdr += chosenOpt.upchargeIdr || 0;
        title = item.title?.trim() || `${pkg.name} (${chosenOpt.label})`;
        perUnitSlots.push({ slotIndex: null, skuId: chosenOpt.skuId, qty: 1 });
      } else if (pkg.fixedComponentsJson) {
        const comps = JSON.parse(pkg.fixedComponentsJson) as Array<{ skuId: string; qty: number }>;
        for (const comp of comps) {
          perUnitSlots.push({ slotIndex: null, skuId: comp.skuId, qty: comp.qty });
        }
      }
    } else {
      return c.json({ error: 'Cart item must specify a boxTemplateId or catalogPackageId.' }, 400);
    }

    for (const s of perUnitSlots) {
      globalReqs.push({ skuId: s.skuId, qty: s.qty * qty });
    }
    subtotalIdr += unitPriceIdr * qty;
    preparedItems.push({ item, qty, title, unitPriceIdr, perUnitSlots, designPayloadJson });
  }

  // Atomic stock reservation in D1
  const reserveResult = await atomicReserveStock(c.env.DB, db, globalReqs, orderCode);
  if (!reserveResult.ok) {
    return c.json({ error: reserveResult.error, skuId: reserveResult.skuId }, 409);
  }

  const ts = nowIso();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const orderId = uid('ord');

  let totalCogsIdr = 0;
  const itemRows = [];
  const slotRows = [];

  for (const p of preparedItems) {
    const orderItemId = uid('itm');
    let unitCostAtSaleIdr = 0;
    for (const sl of p.perUnitSlots) {
      const skuCost = reserveResult.costBySku[sl.skuId] || 0;
      unitCostAtSaleIdr += skuCost * sl.qty;
      slotRows.push({
        id: uid('slt'),
        orderItemId,
        slotIndex: sl.slotIndex,
        skuId: sl.skuId,
        qty: sl.qty * p.qty,
        unitCostAtSaleIdr: skuCost,
      });
    }
    totalCogsIdr += unitCostAtSaleIdr * p.qty;
    itemRows.push({
      id: orderItemId,
      orderId,
      orderSource: p.item.orderSource || 'full_custom',
      catalogPackageId: p.item.catalogPackageId || null,
      boxTemplateId: p.item.boxTemplateId || null,
      themeId: p.item.themeId || null,
      topperId: p.item.topperId || null,
      topperText: p.item.topperText || null,
      giftNote: p.item.giftNote || null,
      title: p.title,
      qty: p.qty,
      unitPriceIdr: p.unitPriceIdr,
      unitCostAtSaleIdr,
      designPayloadJson: p.designPayloadJson,
    });
  }

  const totalIdr = subtotalIdr + chosenShipping.totalFeeIdr;

  await db.insert(orders).values({
    id: orderId,
    orderCode,
    customerName: body.customerName.trim(),
    customerPhone: body.customerPhone.trim(),
    customerEmail: body.customerEmail?.trim() || null,
    deliveryMethod: body.deliveryMethod,
    deliveryArea: quote.areaName,
    deliveryLat: quote.lat,
    deliveryLng: quote.lng,
    deliveryDistanceKm: chosenShipping.distanceKm,
    deliveryAddress:
      body.deliveryMethod === 'self_pickup'
        ? delSettings.originAddress
        : body.deliveryAddress?.trim() || `${quote.areaName}, Bali`,
    deliveryDate: body.deliveryDate,
    deliveryTimeSlot: body.deliveryTimeSlot,
    deliveryBaseFeeIdr: chosenShipping.baseFeeIdr,
    deliveryBufferIdr: chosenShipping.bufferIdr,
    deliveryFeeIdr: chosenShipping.totalFeeIdr,
    subtotalIdr,
    totalIdr,
    totalCogsIdr,
    paymentMethod: body.paymentMethod || 'qris',
    status: 'PENDING',
    expiresAt,
    paidAt: null,
    createdAt: ts,
  });

  for (let i = 0; i < itemRows.length; i += 5) {
    await db.insert(orderItems).values(itemRows.slice(i, i + 5));
  }
  for (let i = 0; i < slotRows.length; i += 12) {
    await db.insert(orderItemSlots).values(slotRows.slice(i, i + 12));
  }

  return c.json(
    {
      orderCode,
      status: 'PENDING',
      subtotalIdr,
      deliveryFeeIdr: chosenShipping.totalFeeIdr,
      totalIdr,
      expiresAt,
    },
    201
  );
});

function normalizePhone(s: string): string {
  const digits = s.replace(/\D/g, '');
  if (digits.startsWith('62') && digits.length > 9) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

type SkuMetaMap = Map<string, { name: string; skuType: string }>;

async function loadSkuMetaMap(db: ReturnType<typeof getDb>): Promise<SkuMetaMap> {
  const rows = await db
    .select({ id: skus.id, name: skus.name, skuType: skus.skuType })
    .from(skus);
  return new Map(rows.map((r) => [r.id, { name: r.name, skuType: r.skuType }]));
}

async function enrichOrder(
  db: ReturnType<typeof getDb>,
  order: typeof orders.$inferSelect,
  skuMap: SkuMetaMap
) {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const slotsByItem: Record<string, Array<typeof orderItemSlots.$inferSelect>> = {};
  for (const it of items) {
    const rawSlots = await db
      .select()
      .from(orderItemSlots)
      .where(eq(orderItemSlots.orderItemId, it.id));
    rawSlots.sort((a, b) => {
      if (a.slotIndex === null && b.slotIndex === null) return 0;
      if (a.slotIndex === null) return 1;
      if (b.slotIndex === null) return -1;
      return a.slotIndex - b.slotIndex;
    });
    slotsByItem[it.id] = rawSlots;
  }
  return {
    ...order,
    items: items.map((it) => ({
      ...it,
      designPayload: it.designPayloadJson ? JSON.parse(it.designPayloadJson) : null,
      slots: (slotsByItem[it.id] || []).map((s) => {
        const meta = skuMap.get(s.skuId);
        return {
          ...s,
          skuName: meta?.name || s.skuId,
          skuType: meta?.skuType || 'sku',
        };
      }),
    })),
  };
}

async function loadOrderDetail(db: ReturnType<typeof getDb>, orderCode: string) {
  const found = await db.select().from(orders).where(eq(orders.orderCode, orderCode));
  const order = found[0];
  if (!order) return null;
  const skuMap = await loadSkuMetaMap(db);
  return enrichOrder(db, order, skuMap);
}

orderRoutes.get('/lookup', async (c) => {
  const q = (c.req.query('q') || '').trim();
  if (!q) {
    return c.json({ error: 'Please enter a WhatsApp number or order code.' }, 400);
  }

  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  await expireStalePendingOrders(c.env.DB, db);

  const isOrderCode = /^LA-/i.test(q);
  let matched: Array<typeof orders.$inferSelect> = [];

  if (isOrderCode) {
    const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
    const target = q.toLowerCase();
    matched = allOrders.filter((o) => o.orderCode.toLowerCase() === target);
  } else {
    const normQ = normalizePhone(q);
    if (normQ.length < 6) {
      return c.json(
        { error: 'Please enter a valid WhatsApp number or order code (starting with LA-).' },
        400
      );
    }
    const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
    matched = allOrders
      .filter((o) => {
        const normPhone = normalizePhone(o.customerPhone);
        return normPhone === normQ || (normQ.length >= 8 && normPhone.endsWith(normQ));
      })
      .slice(0, 20);
  }

  const skuMap = await loadSkuMetaMap(db);
  const results = [];
  for (const order of matched) {
    const enriched = await enrichOrder(db, order, skuMap);
    // Privacy: never expose full street address or email in public lookup results
    results.push({
      ...enriched,
      deliveryAddress: null,
      customerEmail: null,
    });
  }

  return c.json({
    query: q,
    mode: isOrderCode ? 'order_code' : 'phone',
    orders: results,
  });
});

orderRoutes.get('/:code', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  await expireStalePendingOrders(c.env.DB, db);
  const detail = await loadOrderDetail(db, c.req.param('code'));
  if (!detail) return c.json({ error: 'Order not found' }, 404);
  return c.json({ order: detail });
});

/** Payment confirmation & cancellation: transitions PENDING -> PAID | FAILED | EXPIRED | CANCELLED with atomic stock commit or auto-release. */
orderRoutes.post('/:code/pay', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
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
  const outcome = (body as { outcome?: unknown }).outcome;
  if (typeof outcome !== 'string' || !['paid', 'cancelled', 'failed', 'expired'].includes(outcome)) {
    return c.json({ error: 'Invalid payment outcome. Use paid, cancelled, failed, or expired.' }, 400);
  }

  const found = await db.select().from(orders).where(eq(orders.orderCode, code));
  const order = found[0];
  if (!order) return c.json({ error: 'Order not found' }, 404);

  // A PENDING order whose payment window elapsed is expired on demand before any outcome is applied.
  if (order.status === 'PENDING' && order.expiresAt <= nowIso()) {
    const expiredNow = await expirePendingOrder(c.env.DB, db, order.id, code);
    if (expiredNow && outcome !== 'expired') {
      return c.json(
        { error: 'Payment window expired. The order has expired and its reserved stock has been released.' },
        409
      );
    }
  }

  const detail = await loadOrderDetail(db, code);
  if (!detail) return c.json({ error: 'Order not found' }, 404);
  if (detail.status === 'EXPIRED' && outcome === 'expired') {
    return c.json({ order: detail });
  }
  if (detail.status !== 'PENDING') {
    return c.json({ error: `Order is already ${detail.status} and cannot be modified.` }, 400);
  }

  const allSlotReqs = detail.items.flatMap((it) =>
    it.slots.map((s) => ({ skuId: s.skuId, qty: s.qty, unitCostIdr: s.unitCostAtSaleIdr }))
  );
  const ts = nowIso();

  if (outcome === 'paid') {
    await commitReservedStock(c.env.DB, db, allSlotReqs, code);
    await db
      .update(orders)
      .set({ status: 'PAID', paidAt: ts })
      .where(eq(orders.id, detail.id));

    const finRows = [
      {
        id: uid('fin'),
        entryType: 'SALES_REVENUE',
        direction: 'INFLOW',
        amountIdr: detail.subtotalIdr,
        referenceType: 'order',
        referenceId: code,
        category: 'Product Sales',
        description: `${code} - ${detail.items.map((i) => i.title).join(', ')}`,
        createdAt: ts,
      },
      {
        id: uid('fin'),
        entryType: 'COGS',
        direction: 'COST_ALLOCATION',
        amountIdr: detail.totalCogsIdr,
        referenceType: 'order',
        referenceId: code,
        category: 'Cost of Goods Sold',
        description: `Snapshotted COGS for ${code}`,
        createdAt: ts,
      },
    ];
    if (detail.deliveryFeeIdr > 0) {
      finRows.push({
        id: uid('fin'),
        entryType: 'DELIVERY_REVENUE',
        direction: 'INFLOW',
        amountIdr: detail.deliveryFeeIdr,
        referenceType: 'order',
        referenceId: code,
        category: 'GoSend Delivery',
        description: `${code} - ${detail.deliveryMethod} (${detail.deliveryArea || 'Bali'})`,
        createdAt: ts,
      });
    }
    await db.insert(financeEntries).values(finRows);
  } else if (outcome === 'failed' || outcome === 'expired' || outcome === 'cancelled') {
    const reason =
      outcome === 'cancelled'
        ? 'CANCEL_RESTOCK'
        : outcome === 'failed'
          ? 'RELEASE_FAILED'
          : 'RELEASE_EXPIRED';
    const nextStatus =
      outcome === 'cancelled'
        ? 'CANCELLED'
        : outcome === 'failed'
          ? 'FAILED'
          : 'EXPIRED';
    await releaseReservedStock(c.env.DB, db, allSlotReqs, code, reason);
    await db.update(orders).set({ status: nextStatus }).where(eq(orders.id, detail.id));
  } else {
    return c.json({ error: 'Invalid payment outcome. Use paid, cancelled, failed, or expired.' }, 400);
  }

  const updated = await loadOrderDetail(db, code);
  return c.json({ order: updated });
});

/** Re-reserves stock and restarts the 15-minute payment window for a cancelled, expired, or declined order. */
orderRoutes.post('/:code/retry', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const code = c.req.param('code');

  const detail = await loadOrderDetail(db, code);
  if (!detail) return c.json({ error: 'Order not found' }, 404);
  if (!['FAILED', 'EXPIRED', 'CANCELLED'].includes(detail.status)) {
    return c.json({ error: `Only cancelled, expired, or declined orders can be retried (current status: ${detail.status}).` }, 400);
  }
  if (detail.paidAt) {
    // A paid order that was cancelled has already been refunded and restocked; it cannot be reopened.
    return c.json({ error: 'This order was paid and later cancelled, so it cannot be retried. Please place a new order.' }, 409);
  }

  const reqs: SkuRequirement[] = detail.items.flatMap((it) =>
    it.slots.map((s) => ({ skuId: s.skuId, qty: s.qty }))
  );

  const reserveResult = await atomicReserveStock(c.env.DB, db, reqs, code);
  if (!reserveResult.ok) {
    return c.json({ error: reserveResult.error, skuId: reserveResult.skuId }, 409);
  }

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.update(orders).set({ status: 'PENDING', expiresAt }).where(eq(orders.id, detail.id));

  const updated = await loadOrderDetail(db, code);
  return c.json({ order: updated });
});
