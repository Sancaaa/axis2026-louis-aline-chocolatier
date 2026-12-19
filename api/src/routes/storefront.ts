import { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import { Env, getDb } from '../db/client';
import {
  boxTemplates,
  catalogPackages,
  deliverySettings,
  eventThemes,
  flavourProfiles,
  moldProfiles,
  skus,
  topperPresets,
} from '../db/schema';
import { ensureSeeded } from '../db/seed';
import { loadSkuLotsMap, storefrontAvailable, summarizeSkuLots } from '../lib/lots';
import { BALI_AREAS, computeShippingQuotes, DELIVERY_TIME_SLOTS } from '../lib/shipping';
import { todayWita } from '../lib/wita';

export const storefrontRoutes = new Hono<{ Bindings: Env }>();

/**
 * Flavour Profiles are grouped by category in this order and then by their seeded sort_order,
 * so the Flavour Guide reads Art Praline, Passion Praline, Nama, Mendiant regardless of how
 * sort_order values are distributed.
 */
const FLAVOUR_CATEGORY_RANK: Record<string, number> = {
  art_praline: 0,
  passion_praline: 1,
  nama: 2,
  mendiant: 3,
};

storefrontRoutes.get('/bootstrap', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  const [boxes, themes, toppers, packages, allSkus, molds, delSettingsRows, soldBySkuRes, soldByPkgRes, profileRows] = await Promise.all([
    db.select().from(boxTemplates).where(eq(boxTemplates.isActive, 1)).orderBy(asc(boxTemplates.sortOrder)),
    db.select().from(eventThemes).where(eq(eventThemes.isActive, 1)),
    db.select().from(topperPresets).where(eq(topperPresets.isActive, 1)),
    db.select().from(catalogPackages).where(eq(catalogPackages.isActive, 1)).orderBy(asc(catalogPackages.sortOrder)),
    db.select().from(skus).where(eq(skus.isActive, 1)),
    db.select().from(moldProfiles),
    db.select().from(deliverySettings).limit(1),
    c.env.DB.prepare(
      `SELECT s.sku_id AS skuId, SUM(s.qty) AS totalSold
       FROM order_item_slots s
       INNER JOIN order_items i ON i.id = s.order_item_id
       INNER JOIN orders o ON o.id = i.order_id
       WHERE o.status IN ('PAID', 'PACKING', 'READY', 'COMPLETED')
       GROUP BY s.sku_id`
    ).all<{ skuId: string; totalSold: number }>(),
    c.env.DB.prepare(
      `SELECT i.catalog_package_id AS packageId, SUM(i.qty) AS totalSold
       FROM order_items i
       INNER JOIN orders o ON o.id = i.order_id
       WHERE o.status IN ('PAID', 'PACKING', 'READY', 'COMPLETED')
         AND i.catalog_package_id IS NOT NULL
       GROUP BY i.catalog_package_id`
    ).all<{ packageId: string; totalSold: number }>(),
    db.select().from(flavourProfiles).orderBy(asc(flavourProfiles.sortOrder), asc(flavourProfiles.key)),
  ]);

  const skuSoldMap = new Map<string, number>();
  for (const row of soldBySkuRes.results || []) {
    skuSoldMap.set(row.skuId, Number(row.totalSold) || 0);
  }

  const pkgSoldMap = new Map<string, number>();
  for (const row of soldByPkgRes.results || []) {
    pkgSoldMap.set(row.packageId, Number(row.totalSold) || 0);
  }

  const bestSellerSkuIds = new Set<string>();
  const topArtPralines = allSkus
    .filter((s) => s.skuType === 'art_praline' && (skuSoldMap.get(s.id) || 0) > 0)
    .sort((a, b) => (skuSoldMap.get(b.id) || 0) - (skuSoldMap.get(a.id) || 0) || a.name.localeCompare(b.name))
    .slice(0, 4);
  for (const s of topArtPralines) bestSellerSkuIds.add(s.id);

  const topPassionPralines = allSkus
    .filter((s) => s.skuType === 'passion_praline' && (skuSoldMap.get(s.id) || 0) > 0)
    .sort((a, b) => (skuSoldMap.get(b.id) || 0) - (skuSoldMap.get(a.id) || 0) || a.name.localeCompare(b.name))
    .slice(0, 2);
  for (const s of topPassionPralines) bestSellerSkuIds.add(s.id);

  const topMendiantCoins = allSkus
    .filter((s) => s.skuType === 'mendiant_coin' && (skuSoldMap.get(s.id) || 0) > 0)
    .sort((a, b) => (skuSoldMap.get(b.id) || 0) - (skuSoldMap.get(a.id) || 0) || a.name.localeCompare(b.name))
    .slice(0, 2);
  for (const s of topMendiantCoins) bestSellerSkuIds.add(s.id);

  // Expired finished-goods lots are dead stock and never count as available.
  const today = todayWita();
  const lotsMap = await loadSkuLotsMap(db, allSkus.map((s) => s.id));

  const skuList = allSkus.map((s) => {
    const { expired } = summarizeSkuLots(lotsMap.get(s.id) ?? [], today);
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      skuType: s.skuType,
      shape: s.shape,
      isMolded: Boolean(s.isMolded),
      alcohol: Boolean(s.alcohol),
      nuts: Boolean(s.nuts),
      description: s.description,
      imageUrl: s.imageUrl,
      onHand: s.onHand,
      reserved: s.reserved,
      available: storefrontAvailable(s.onHand, s.reserved, expired),
      reorderLevel: s.reorderLevel,
      retailPriceIdr: s.retailPriceIdr,
      totalSold: skuSoldMap.get(s.id) || 0,
      isBestSeller: bestSellerSkuIds.has(s.id),
    };
  });

  const parsedBoxes = boxes.map((b) => ({
    id: b.id,
    name: b.name,
    short: b.shortLabel,
    pralineLine: b.pralineLine,
    price: b.priceIdr,
    w: b.width,
    h: b.height,
    themable: Boolean(b.themable),
    topper: b.topperJson ? JSON.parse(b.topperJson) : null,
    cupGrid: b.cupGridJson ? JSON.parse(b.cupGridJson) : null,
    slots: JSON.parse(b.slotsJson),
    packagingSkuId: b.packagingSkuId,
    isSeasonal: Boolean(b.isSeasonal),
  }));

  const parsedThemes = themes.map((t) => ({
    id: t.id,
    name: t.name,
    badge: t.badge,
    insert: t.insertImage,
    scene: t.sceneImage,
    ribbon: [t.ribbonPrimary, t.ribbonAccent] as [string, string],
  }));

  const parsedToppers = toppers.map((t) => ({
    id: t.id,
    label: t.label,
    text: t.textValue || undefined,
    skuId: t.skuId,
  }));

  const bestSellerPackageIds = new Set<string>();
  const topSoldPackages = packages
    .filter((p) => (pkgSoldMap.get(p.id) || 0) > 0)
    .sort((a, b) => (pkgSoldMap.get(b.id) || 0) - (pkgSoldMap.get(a.id) || 0) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .slice(0, 4);
  for (const p of topSoldPackages) bestSellerPackageIds.add(p.id);

  if (bestSellerPackageIds.size < 4) {
    const featuredFallback = packages
      .filter((p) => Boolean(p.isFeatured) && !bestSellerPackageIds.has(p.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const p of featuredFallback) {
      if (bestSellerPackageIds.size >= 4) break;
      bestSellerPackageIds.add(p.id);
    }
  }

  const parsedPackages = packages.map((p) => ({
    id: p.id,
    name: p.name,
    collection: p.collection,
    productKind: p.productKind,
    description: p.description,
    priceIdr: p.priceIdr,
    imageUrl: p.imageUrl,
    boxTemplateId: p.boxTemplateId,
    themeId: p.themeId,
    topperId: p.topperId,
    defaultSlots: p.defaultSlotsJson ? JSON.parse(p.defaultSlotsJson) : null,
    fixedComponents: p.fixedComponentsJson ? JSON.parse(p.fixedComponentsJson) : null,
    options: p.optionsJson ? JSON.parse(p.optionsJson) : null,
    isFeatured: Boolean(p.isFeatured),
    totalSold: pkgSoldMap.get(p.id) || 0,
    isBestSeller: bestSellerPackageIds.has(p.id),
  }));

  const parsedFlavourProfiles = profileRows
    .slice()
    .sort(
      (a, b) =>
        (FLAVOUR_CATEGORY_RANK[a.category] ?? 99) - (FLAVOUR_CATEGORY_RANK[b.category] ?? 99) ||
        a.sortOrder - b.sortOrder ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    )
    .map((p) => ({
    key: p.key,
    id: p.id,
    skuId: p.skuId,
    category: p.category,
    name: p.name,
    desc: p.description,
    keyIngredients: JSON.parse(p.keyIngredientsJson || '[]') as string[],
    flags: {
      nuts: Boolean(p.flagNuts),
      fruit: Boolean(p.flagFruit),
      alcohol: Boolean(p.flagAlcohol),
      dairy: Boolean(p.flagDairy),
      gluten: Boolean(p.flagGluten),
      coffee: Boolean(p.flagCoffee),
    },
    sortOrder: p.sortOrder,
  }));

  const delSettings = delSettingsRows[0];

  return c.json({
    store: {
      name: 'Louis-Aline Chocolatier',
      tagline: 'Handmade Chocolate in Denpasar, Bali',
      address: delSettings?.originAddress || 'Jl. Perumahan Gg. Buana Permai No.8 Blk 2A, Padangsambian, Denpasar Barat, Bali 80117',
      phone: '0818-0880-0006',
      whatsapp: '6281808800006',
      deliveryHours: `${String(delSettings?.openHourWita ?? 9).padStart(2, '0')}:00 to ${String(delSettings?.closeHourWita ?? 19).padStart(2, '0')}:00 WITA`,
    },
    boxes: parsedBoxes,
    themes: parsedThemes,
    toppers: parsedToppers,
    packages: parsedPackages,
    skus: skuList,
    flavourProfiles: parsedFlavourProfiles,
    moldProfiles: molds,
    baliAreas: BALI_AREAS,
    deliveryTimeSlots: DELIVERY_TIME_SLOTS,
    deliverySettings: delSettings,
    infoCharts: [
      { id: 'art-flavours', title: 'Art Pralines Flavour Guide (15 Flavours)', imageUrl: '/assets/catalog/038-pralines-flavours.jpg' },
      { id: 'passion-flavours', title: 'Passion Pralines Flavour Guide (8 Flavours)', imageUrl: '/assets/catalog/039-passion-pralines-flavours.jpg' },
    ],
  });
});

storefrontRoutes.get('/stock', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const allSkus = await db.select().from(skus).where(eq(skus.isActive, 1));
  const today = todayWita();
  const lotsMap = await loadSkuLotsMap(db, allSkus.map((s) => s.id));
  const map: Record<string, { onHand: number; reserved: number; available: number }> = {};
  for (const s of allSkus) {
    const { expired } = summarizeSkuLots(lotsMap.get(s.id) ?? [], today);
    map[s.id] = {
      onHand: s.onHand,
      reserved: s.reserved,
      available: storefrontAvailable(s.onHand, s.reserved, expired),
    };
  }
  return c.json({ stock: map });
});

storefrontRoutes.post('/shipping/quote', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const body = await c.req.json<{ areaId?: string; lat?: number; lng?: number; isScheduled?: boolean }>();
  const rows = await db.select().from(deliverySettings).limit(1);
  const settings = rows[0];
  if (!settings) return c.json({ error: 'Delivery settings not configured' }, 500);
  const quote = computeShippingQuotes(settings, body || {});
  return c.json(quote);
});
