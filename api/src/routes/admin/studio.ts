import { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import { Env, getDb, nowIso, uid, type DB } from '../../db/client';
import {
  boxTemplates,
  catalogPackages,
  deliverySettings,
  eventThemes,
  skus,
  stockMovements,
  topperPresets,
} from '../../db/schema';
import { ensureSeeded, seedDatabase } from '../../db/seed';
import { requireAdmin } from './middleware';

type BatchQuery = Parameters<DB['batch']>[0][number];

export const adminStudioRoutes = new Hono<{ Bindings: Env }>();
adminStudioRoutes.use('*', requireAdmin);

// --- Validation helpers ---

function isValidHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

function isNonNegativeInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= 0;
}

function isPositiveInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v > 0;
}

function isNonBlankString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNonBlankStringMax(v: unknown, max: number): v is string {
  return isNonBlankString(v) && v.trim().length <= max;
}

function isKnownShape(v: unknown): v is 'round' | 'leaf' | 'heart' | 'square' | 'cup' | 'pyramid' {
  return v === 'round' || v === 'leaf' || v === 'heart' || v === 'square' || v === 'cup' || v === 'pyramid';
}

function isSlotObject(v: unknown): v is { x: number; y: number; shape: string; rot?: number } {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.x === 'number' && Number.isFinite(o.x) &&
         typeof o.y === 'number' && Number.isFinite(o.y) &&
         isKnownShape(o.shape) &&
         (o.rot === undefined || (typeof o.rot === 'number' && Number.isFinite(o.rot)));
}

const VALID_PRALINE_LINES = ['art', 'passion', 'mixed'] as const;
const VALID_SKU_TYPES = ['art_praline', 'passion_praline', 'mendiant', 'nama', 'box_packaging', 'topper'] as const;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

async function checkDuplicateBox(db: ReturnType<typeof getDb>, name: string, id?: string): Promise<boolean> {
  const existing = await db.select({ id: boxTemplates.id }).from(boxTemplates).where(eq(boxTemplates.name, name.trim())).limit(1);
  return existing.length > 0 && existing[0].id !== id;
}

async function checkDuplicateTheme(db: ReturnType<typeof getDb>, name: string, id?: string): Promise<boolean> {
  const existing = await db.select({ id: eventThemes.id }).from(eventThemes).where(eq(eventThemes.name, name.trim())).limit(1);
  return existing.length > 0 && existing[0].id !== id;
}

async function checkDuplicateTopperPreset(db: ReturnType<typeof getDb>, label: string): Promise<boolean> {
  const existing = await db.select({ id: topperPresets.id }).from(topperPresets).where(eq(topperPresets.label, label.trim())).limit(1);
  return existing.length > 0;
}

async function boxIdExists(db: ReturnType<typeof getDb>, id: string): Promise<boolean> {
  const existing = await db.select({ id: boxTemplates.id }).from(boxTemplates).where(eq(boxTemplates.id, id)).limit(1);
  return existing.length > 0;
}

async function themeIdExists(db: ReturnType<typeof getDb>, id: string): Promise<boolean> {
  const existing = await db.select({ id: eventThemes.id }).from(eventThemes).where(eq(eventThemes.id, id)).limit(1);
  return existing.length > 0;
}

async function topperPresetIdExists(db: ReturnType<typeof getDb>, id: string): Promise<boolean> {
  const existing = await db.select({ id: topperPresets.id }).from(topperPresets).where(eq(topperPresets.id, id)).limit(1);
  return existing.length > 0;
}

async function skuIdExists(db: ReturnType<typeof getDb>, id: string): Promise<boolean> {
  const existing = await db.select({ id: skus.id }).from(skus).where(eq(skus.id, id)).limit(1);
  return existing.length > 0;
}

adminStudioRoutes.get('/all', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const [boxes, themes, toppers, packages, allSkus, delSettings] = await Promise.all([
    db.select().from(boxTemplates).orderBy(asc(boxTemplates.sortOrder)),
    db.select().from(eventThemes),
    db.select().from(topperPresets),
    db.select().from(catalogPackages).orderBy(asc(catalogPackages.sortOrder)),
    db.select().from(skus),
    db.select().from(deliverySettings).limit(1),
  ]);

  const skuMap = new Map(allSkus.map((s) => [s.id, s]));

  return c.json({
    boxes: boxes.map((b) => {
      const pkgSku = skuMap.get(b.packagingSkuId);
      return {
        ...b,
        themable: Boolean(b.themable),
        isSeasonal: Boolean(b.isSeasonal),
        isActive: Boolean(b.isActive),
        topper: b.topperJson ? JSON.parse(b.topperJson) : null,
        cupGrid: b.cupGridJson ? JSON.parse(b.cupGridJson) : null,
        slots: JSON.parse(b.slotsJson),
        packagingStock: pkgSku ? Math.max(0, pkgSku.onHand - pkgSku.reserved) : 0,
        packagingCostIdr: pkgSku?.movingAvgCostIdr || 0,
      };
    }),
    themes: themes.map((t) => ({ ...t, isActive: Boolean(t.isActive) })),
    toppers: toppers.map((t) => ({ ...t, isActive: Boolean(t.isActive) })),
    packages: packages.map((p) => {
      // Compute dynamic availability & estimated margin for Admin visibility
      let estCogs = 0;
      const missingSkus: string[] = [];
      if (p.defaultSlotsJson && p.boxTemplateId) {
        const box = boxes.find((b) => b.id === p.boxTemplateId);
        if (box) {
          const bSku = skuMap.get(box.packagingSkuId);
          estCogs += bSku?.movingAvgCostIdr || 26000;
          if (bSku && bSku.onHand - bSku.reserved <= 0) missingSkus.push(bSku.name);
        }
        const slots = JSON.parse(p.defaultSlotsJson) as string[];
        const counts: Record<string, number> = {};
        slots.forEach((id) => (counts[id] = (counts[id] || 0) + 1));
        for (const [sid, qty] of Object.entries(counts)) {
          const s = skuMap.get(sid);
          if (s) {
            estCogs += s.movingAvgCostIdr * qty;
            if (s.onHand - s.reserved < qty) missingSkus.push(s.name);
          }
        }
      } else if (p.fixedComponentsJson) {
        const comps = JSON.parse(p.fixedComponentsJson) as Array<{ skuId: string; qty: number }>;
        for (const comp of comps) {
          const s = skuMap.get(comp.skuId);
          if (s) {
            estCogs += s.movingAvgCostIdr * comp.qty;
            if (s.onHand - s.reserved < comp.qty) missingSkus.push(s.name);
          }
        }
      }
      // Issue 71: Include topper SKU cost and stock
      if (p.topperId) {
        const topperSku = skuMap.get(`topper-${p.topperId}`);
        if (topperSku) {
          estCogs += topperSku.movingAvgCostIdr;
          if (topperSku.onHand - topperSku.reserved <= 0) missingSkus.push(topperSku.name);
        }
      }
      return {
        ...p,
        isFeatured: Boolean(p.isFeatured),
        isActive: Boolean(p.isActive),
        defaultSlots: p.defaultSlotsJson ? JSON.parse(p.defaultSlotsJson) : null,
        fixedComponents: p.fixedComponentsJson ? JSON.parse(p.fixedComponentsJson) : null,
        estCogsIdr: estCogs,
        estMarginPct: p.priceIdr > 0 ? Math.round(((p.priceIdr - estCogs) / p.priceIdr) * 1000) / 10 : 0,
        missingSkus,
      };
    }),
    deliverySettings: delSettings[0] || null,
  });
});

/** Create a dynamic new Box Template (Grid Generator or Visual Layout) & auto-provision its Packaging SKU! */
adminStudioRoutes.post('/boxes', async (c) => {
  const db = getDb(c.env.DB);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const name = b.name;
  const shortLabel = b.shortLabel;
  const pralineLine = b.pralineLine;
  const priceIdr = b.priceIdr;
  const width = b.width;
  const height = b.height;
  const themable = b.themable;
  const topper = b.topper;
  const cupGrid = b.cupGrid;
  const slots = b.slots;
  const isSeasonal = b.isSeasonal;
  const initialPackagingStock = b.initialPackagingStock;
  const packagingCostIdr = b.packagingCostIdr;
  const customId = b.id;

  // Validate required fields
  if (!isNonBlankStringMax(name, 80)) return c.json({ error: 'Name must be a non-empty string (max 80 characters).' }, 400);
  if (!isNonBlankStringMax(shortLabel, 8)) return c.json({ error: 'Short label must be a non-empty string (max 8 characters).' }, 400);
  if (!isPositiveInteger(priceIdr) || priceIdr > 100_000_000) return c.json({ error: 'Price must be a positive integer (max 100,000,000).' }, 400);
  if (!Array.isArray(slots) || slots.length === 0) return c.json({ error: 'At least one cavity slot is required (array of slot objects).' }, 400);
  if (!slots.every(isSlotObject)) return c.json({ error: 'Each slot must be an object with numeric x, y and a known shape (round, leaf, heart, square, cup, pyramid).' }, 400);
  if (width !== undefined && !isNonNegativeInteger(width)) return c.json({ error: 'Width must be a non-negative integer.' }, 400);
  if (height !== undefined && !isNonNegativeInteger(height)) return c.json({ error: 'Height must be a non-negative integer.' }, 400);
  if (pralineLine !== undefined && !VALID_PRALINE_LINES.includes(pralineLine as typeof VALID_PRALINE_LINES[number])) return c.json({ error: `pralineLine must be one of: ${VALID_PRALINE_LINES.join(', ')}` }, 400);
  if (themable !== undefined && typeof themable !== 'boolean') return c.json({ error: 'themable must be a boolean.' }, 400);
  if (isSeasonal !== undefined && typeof isSeasonal !== 'boolean') return c.json({ error: 'isSeasonal must be a boolean.' }, 400);
  if (initialPackagingStock !== undefined && (!isNonNegativeInteger(initialPackagingStock) || initialPackagingStock > 100_000)) return c.json({ error: 'Initial packaging stock must be a non-negative integer (max 100,000).' }, 400);
  if (packagingCostIdr !== undefined && (!isNonNegativeInteger(packagingCostIdr) || packagingCostIdr > 100_000_000)) return c.json({ error: 'Packaging cost must be a non-negative integer (max 100,000,000).' }, 400);
  if (topper !== null && topper !== undefined) {
    if (typeof topper !== 'object' || !isNonNegativeInteger((topper as Record<string, unknown>).x) || !isNonNegativeInteger((topper as Record<string, unknown>).y) || !isNonNegativeInteger((topper as Record<string, unknown>).w) || !isNonNegativeInteger((topper as Record<string, unknown>).h)) {
      return c.json({ error: 'topper must be null or an object with numeric x, y, w, h.' }, 400);
    }
  }
  if (cupGrid !== null && cupGrid !== undefined) {
    if (typeof cupGrid !== 'object' || !isPositiveInteger((cupGrid as Record<string, unknown>).cols) || !isPositiveInteger((cupGrid as Record<string, unknown>).rows) || !isPositiveInteger((cupGrid as Record<string, unknown>).cell) || !isNonNegativeInteger((cupGrid as Record<string, unknown>).pad)) {
      return c.json({ error: 'cupGrid must be null or an object with positive integer cols, rows, cell and non-negative integer pad.' }, 400);
    }
  }
  if (customId !== undefined && !isNonBlankString(customId)) {
    return c.json({ error: 'id must be a non-empty string.' }, 400);
  }

  // Pre-check duplicate box name and slug/id collisions
  if (await checkDuplicateBox(db, name)) {
    return c.json({ error: 'A box template with this name already exists.' }, 409);
  }

  const slug = slugify(typeof customId === 'string' ? customId : name) || uid('box');
  const packagingSkuId = `box-${slug}`;
  if ((await boxIdExists(db, slug)) || (await skuIdExists(db, packagingSkuId))) {
    return c.json({ error: 'A box template with this id already exists.' }, 409);
  }
  const ts = nowIso();
  const initStock = isNonNegativeInteger(initialPackagingStock) ? initialPackagingStock : 20;
  const pkgCost = isNonNegativeInteger(packagingCostIdr) ? packagingCostIdr : 30000;

  // Wrap multi-table writes in db.batch for atomicity
  const batchOps: BatchQuery[] = [
    db.insert(skus).values({
      id: packagingSkuId,
      code: null,
      name: `Rigid Gift Box — ${name.trim()}`,
      skuType: 'box_packaging',
      shape: null,
      isMolded: 0,
      alcohol: 0,
      nuts: 0,
      description: `Dynamic packaging SKU created via Admin Box Studio (${slots.length} cavities).`,
      imageUrl: null,
      onHand: initStock,
      reserved: 0,
      reorderLevel: 6,
      movingAvgCostIdr: pkgCost,
      retailPriceIdr: 0,
      isActive: 1,
      updatedAt: ts,
    }),
  ];

  if (initStock > 0) {
    batchOps.push(db.insert(stockMovements).values({
      id: uid('mov'),
      skuId: packagingSkuId,
      movementType: 'RESTOCK_IN',
      qtyDeltaOnHand: initStock,
      qtyDeltaReserved: 0,
      unitCostIdr: pkgCost,
      referenceType: 'studio',
      referenceId: slug,
      note: `Initial stock for new dynamic box "${name.trim()}"`,
      createdAt: ts,
    }));
  }

  batchOps.push(db.insert(boxTemplates).values({
    id: slug,
    name: name.trim(),
    shortLabel: shortLabel.trim(),
    pralineLine: (typeof pralineLine === 'string' && VALID_PRALINE_LINES.includes(pralineLine as typeof VALID_PRALINE_LINES[number])) ? pralineLine : 'art',
    priceIdr: Math.round(priceIdr),
    width: isNonNegativeInteger(width) ? width : 1000,
    height: isNonNegativeInteger(height) ? height : 620,
    themable: themable === false ? 0 : 1,
    topperJson: topper ? JSON.stringify(topper) : null,
    cupGridJson: cupGrid ? JSON.stringify(cupGrid) : null,
    slotsJson: JSON.stringify(slots),
    packagingSkuId,
    isSeasonal: isSeasonal ? 1 : 0,
    isActive: 1,
    sortOrder: 50,
  }));

  try {
    await db.batch(batchOps as [BatchQuery, ...BatchQuery[]]);
  } catch (e) {
    return c.json({ error: 'Failed to create box template and packaging SKU.' }, 500);
  }

  return c.json({ ok: true, boxId: slug, packagingSkuId }, 201);
});

adminStudioRoutes.patch('/boxes/:id', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  let hasChanges = false;

  if (b.name !== undefined) {
    if (!isNonBlankStringMax(b.name, 80)) return c.json({ error: 'Name must be a non-empty string (max 80 characters).' }, 400);
    if (await checkDuplicateBox(db, b.name as string, id)) return c.json({ error: 'A box template with this name already exists.' }, 409);
    patch.name = (b.name as string).trim();
    hasChanges = true;
  }
  if (b.priceIdr !== undefined) {
    if (!isPositiveInteger(b.priceIdr) || b.priceIdr > 100_000_000) return c.json({ error: 'Price must be a positive integer (max 100,000,000).' }, 400);
    patch.priceIdr = Math.round(b.priceIdr as number);
    hasChanges = true;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return c.json({ error: 'isActive must be a boolean.' }, 400);
    patch.isActive = b.isActive ? 1 : 0;
    hasChanges = true;
  }
  if (b.isSeasonal !== undefined) {
    if (typeof b.isSeasonal !== 'boolean') return c.json({ error: 'isSeasonal must be a boolean.' }, 400);
    patch.isSeasonal = b.isSeasonal ? 1 : 0;
    hasChanges = true;
  }

  if (!hasChanges) return c.json({ error: 'No valid fields to update.' }, 400);

  const result = await db.update(boxTemplates).set(patch).where(eq(boxTemplates.id, id));
  // D1 doesn't return affected rows count reliably; check if row exists
  const existing = await db.select({ id: boxTemplates.id }).from(boxTemplates).where(eq(boxTemplates.id, id)).limit(1);
  if (existing.length === 0) return c.json({ error: 'Box template not found.' }, 404);

  return c.json({ ok: true });
});

/** Create a dynamic Seasonal Event Theme (e.g., Eid Mubarak, Lunar New Year, Corporate). */
adminStudioRoutes.post('/themes', async (c) => {
  const db = getDb(c.env.DB);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const name = b.name;
  const badge = b.badge;
  const insertImage = b.insertImage;
  const sceneImage = b.sceneImage;
  const ribbonPrimary = b.ribbonPrimary;
  const ribbonAccent = b.ribbonAccent;
  const topperText = b.topperText;

  if (!isNonBlankStringMax(name, 80)) return c.json({ error: 'Theme name is required (max 80 characters).' }, 400);
  if (badge !== undefined && badge !== null && !isNonBlankStringMax(badge, 40)) return c.json({ error: 'Badge must be a non-empty string (max 40 characters) or null.' }, 400);
  if (insertImage !== undefined && !isNonBlankString(insertImage)) return c.json({ error: 'insertImage must be a non-empty string.' }, 400);
  if (sceneImage !== undefined && !isNonBlankString(sceneImage)) return c.json({ error: 'sceneImage must be a non-empty string.' }, 400);
  if (!isValidHexColor(ribbonPrimary)) return c.json({ error: 'ribbonPrimary must be a valid hex color (e.g., #1f5c43).' }, 400);
  if (!isValidHexColor(ribbonAccent)) return c.json({ error: 'ribbonAccent must be a valid hex color (e.g., #e5c15d).' }, 400);
  if (topperText !== undefined && topperText !== null && typeof topperText !== 'string') return c.json({ error: 'topperText must be a string or null.' }, 400);
  if (typeof topperText === 'string' && topperText.trim().length > 60) return c.json({ error: 'topperText must be at most 60 characters.' }, 400);

  // Pre-check duplicate theme name and slug/id collisions
  if (await checkDuplicateTheme(db, name)) return c.json({ error: 'A theme with this name already exists.' }, 409);

  const id = slugify(name) || uid('thm');
  if (await themeIdExists(db, id)) return c.json({ error: 'A theme with this id already exists.' }, 409);
  const ts = nowIso();

  const batchOps: BatchQuery[] = [
    db.insert(eventThemes).values({
      id,
      name: name.trim(),
      badge: badge && typeof badge === 'string' ? badge.trim() : 'Seasonal',
      insertImage: insertImage && typeof insertImage === 'string' ? insertImage.trim() : '/assets/inserts/classic.jpg',
      sceneImage: sceneImage && typeof sceneImage === 'string' ? sceneImage.trim() : '/assets/scenes/classic.jpg',
      ribbonPrimary,
      ribbonAccent,
      isActive: 1,
    }),
  ];

  // Optionally create a matching topper preset & topper SKU for this event!
  if (topperText && typeof topperText === 'string' && topperText.trim()) {
    const topperLabel = topperText.trim();
    if (await checkDuplicateTopperPreset(db, topperLabel)) return c.json({ error: 'A topper preset with this label already exists.' }, 409);
    const topperId = `topper-${id}`;
    if ((await topperPresetIdExists(db, id)) || (await skuIdExists(db, topperId))) {
      return c.json({ error: 'A topper preset or SKU with this id already exists.' }, 409);
    }
    batchOps.push(db.insert(skus).values({
      id: topperId,
      code: null,
      name: `Gold Acrylic Topper — ${topperLabel}`,
      skuType: 'topper',
      shape: null,
      isMolded: 0,
      alcohol: 0,
      nuts: 0,
      description: `Event acrylic topper for ${name.trim()}.`,
      imageUrl: null,
      onHand: 20,
      reserved: 0,
      reorderLevel: 5,
      movingAvgCostIdr: 10500,
      retailPriceIdr: 0,
      isActive: 1,
      updatedAt: ts,
    }));

    // Issue 70: Add RESTOCK_IN movement for topper SKU creation
    batchOps.push(db.insert(stockMovements).values({
      id: uid('mov'),
      skuId: topperId,
      movementType: 'RESTOCK_IN',
      qtyDeltaOnHand: 20,
      qtyDeltaReserved: 0,
      unitCostIdr: 10500,
      referenceType: 'studio',
      referenceId: id,
      note: `Initial stock for new event topper "${topperLabel}"`,
      createdAt: ts,
    }));

    batchOps.push(db.insert(topperPresets).values({
      id,
      label: topperLabel,
      textValue: topperLabel,
      skuId: topperId,
      isActive: 1,
    }));
  }

  try {
    await db.batch(batchOps as [BatchQuery, ...BatchQuery[]]);
  } catch (e) {
    return c.json({ error: 'Failed to create theme and topper.' }, 500);
  }

  return c.json({ ok: true, id }, 201);
});

adminStudioRoutes.patch('/themes/:id', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  let hasChanges = false;

  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return c.json({ error: 'isActive must be a boolean.' }, 400);
    patch.isActive = b.isActive ? 1 : 0;
    hasChanges = true;
  }
  if (b.name !== undefined) {
    if (!isNonBlankStringMax(b.name, 80)) return c.json({ error: 'Name must be a non-empty string (max 80 characters).' }, 400);
    if (await checkDuplicateTheme(db, b.name as string, id)) return c.json({ error: 'A theme with this name already exists.' }, 409);
    patch.name = (b.name as string).trim();
    hasChanges = true;
  }
  if (b.badge !== undefined) {
    if (b.badge !== null && !isNonBlankStringMax(b.badge, 40)) return c.json({ error: 'Badge must be a non-empty string (max 40 characters) or null.' }, 400);
    patch.badge = b.badge as string | null;
    hasChanges = true;
  }

  if (!hasChanges) return c.json({ error: 'No valid fields to update.' }, 400);

  const existing = await db.select({ id: eventThemes.id }).from(eventThemes).where(eq(eventThemes.id, id)).limit(1);
  if (existing.length === 0) return c.json({ error: 'Theme not found.' }, 404);

  await db.update(eventThemes).set(patch).where(eq(eventThemes.id, id));
  return c.json({ ok: true });
});

adminStudioRoutes.patch('/catalog/:id', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  let hasChanges = false;

  if (b.priceIdr !== undefined) {
    if (!isPositiveInteger(b.priceIdr) || b.priceIdr > 100_000_000) return c.json({ error: 'Price must be a positive integer (max 100,000,000).' }, 400);
    patch.priceIdr = Math.round(b.priceIdr as number);
    hasChanges = true;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return c.json({ error: 'isActive must be a boolean.' }, 400);
    patch.isActive = b.isActive ? 1 : 0;
    hasChanges = true;
  }
  if (b.isFeatured !== undefined) {
    if (typeof b.isFeatured !== 'boolean') return c.json({ error: 'isFeatured must be a boolean.' }, 400);
    patch.isFeatured = b.isFeatured ? 1 : 0;
    hasChanges = true;
  }
  if (b.name !== undefined) {
    if (!isNonBlankStringMax(b.name, 120)) return c.json({ error: 'Name must be a non-empty string (max 120 characters).' }, 400);
    patch.name = (b.name as string).trim();
    hasChanges = true;
  }

  if (!hasChanges) return c.json({ error: 'No valid fields to update.' }, 400);

  const existing = await db.select({ id: catalogPackages.id }).from(catalogPackages).where(eq(catalogPackages.id, id)).limit(1);
  if (existing.length === 0) return c.json({ error: 'Catalog package not found.' }, 404);

  await db.update(catalogPackages).set(patch).where(eq(catalogPackages.id, id));
  return c.json({ ok: true });
});

/** Update Bali GoSend rates & scheduled surge buffer. */
adminStudioRoutes.patch('/delivery-settings', async (c) => {
  const db = getDb(c.env.DB);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const b = body as Record<string, unknown>;
  const patch: Record<string, unknown> = { updatedAt: nowIso() };
  let hasChanges = false;

  if (b.instantBaseIdr !== undefined) {
    if (!isNonNegativeInteger(b.instantBaseIdr)) return c.json({ error: 'instantBaseIdr must be a non-negative integer.' }, 400);
    patch.instantBaseIdr = Math.round(b.instantBaseIdr as number);
    hasChanges = true;
  }
  if (b.instantPerKmIdr !== undefined) {
    if (!isNonNegativeInteger(b.instantPerKmIdr)) return c.json({ error: 'instantPerKmIdr must be a non-negative integer.' }, 400);
    patch.instantPerKmIdr = Math.round(b.instantPerKmIdr as number);
    hasChanges = true;
  }
  if (b.samedayBaseIdr !== undefined) {
    if (!isNonNegativeInteger(b.samedayBaseIdr)) return c.json({ error: 'samedayBaseIdr must be a non-negative integer.' }, 400);
    patch.samedayBaseIdr = Math.round(b.samedayBaseIdr as number);
    hasChanges = true;
  }
  if (b.samedayPerKmIdr !== undefined) {
    if (!isNonNegativeInteger(b.samedayPerKmIdr)) return c.json({ error: 'samedayPerKmIdr must be a non-negative integer.' }, 400);
    patch.samedayPerKmIdr = Math.round(b.samedayPerKmIdr as number);
    hasChanges = true;
  }
  if (b.scheduledBufferPct !== undefined) {
    if (!isNonNegativeInteger(b.scheduledBufferPct) || (b.scheduledBufferPct as number) > 100) return c.json({ error: 'scheduledBufferPct must be an integer between 0 and 100.' }, 400);
    patch.scheduledBufferPct = Math.round(b.scheduledBufferPct as number);
    hasChanges = true;
  }
  if (b.scheduledBufferMinIdr !== undefined) {
    if (!isNonNegativeInteger(b.scheduledBufferMinIdr)) return c.json({ error: 'scheduledBufferMinIdr must be a non-negative integer.' }, 400);
    patch.scheduledBufferMinIdr = Math.round(b.scheduledBufferMinIdr as number);
    hasChanges = true;
  }

  if (!hasChanges) return c.json({ error: 'No valid fields to update.' }, 400);

  await db.update(deliverySettings).set(patch).where(eq(deliverySettings.id, 'default'));
  return c.json({ ok: true });
});

/** Reset shared D1 database back to clean 21-day demo seed (for AXIS 2026 judging). */
adminStudioRoutes.post('/demo/reset', async (c) => {
  const db = getDb(c.env.DB);
  await seedDatabase(c.env.DB, db);
  return c.json({ ok: true, message: 'Demo dataset reset to fresh 21-day baseline.' });
});
