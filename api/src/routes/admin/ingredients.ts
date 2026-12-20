import { Context, Hono } from 'hono';
import { asc, desc, eq } from 'drizzle-orm';
import { DB, Env, getDb, nowIso, uid } from '../../db/client';
import {
  flavourProfiles,
  rawMaterialPurchases,
  rawMaterials,
  skuRecipes,
  skus,
  stockMovements,
} from '../../db/schema';
import { FLAVOUR_FILTER_META } from '../../db/flavourSeedData';
import { ensureSeeded } from '../../db/seed';
import { syncSkuAllergenFlags } from '../../lib/allergens';
import { requireAdmin } from './middleware';

export const adminIngredientsRoutes = new Hono<{ Bindings: Env }>();
adminIngredientsRoutes.use('*', requireAdmin);

const FLAVOUR_CATEGORIES = ['art_praline', 'passion_praline', 'nama', 'mendiant'] as const;
type FlavourCategory = (typeof FLAVOUR_CATEGORIES)[number];
const RAW_MATERIAL_UNITS = ['g', 'ml', 'pcs'] as const;
type RawMaterialUnit = (typeof RAW_MATERIAL_UNITS)[number];
const FLAG_KEYS = ['nuts', 'fruit', 'alcohol', 'dairy', 'gluten', 'coffee'] as const;
type FlagKey = (typeof FLAG_KEYS)[number];

const SLUG_RE = /^[a-z0-9-]+$/;

type BatchQuery = Parameters<DB['batch']>[0][number];
type FlavourProfileRow = typeof flavourProfiles.$inferSelect;

interface RecipeLineSummary {
  rawMaterialId: string;
  rawName: string;
  unit: string;
  qtyPerUnit: number;
  unitCost: number;
  lineCostIdr: number;
}

interface MappedProfile {
  key: string;
  id: string;
  skuId: string | null;
  category: FlavourCategory;
  name: string;
  desc: string;
  keyIngredients: string[];
  flags: Record<FlagKey, boolean>;
  sortOrder: number;
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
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

function mapProfile(row: FlavourProfileRow): MappedProfile {
  let keyIngredients: string[] = [];
  try {
    const parsed = JSON.parse(row.keyIngredientsJson || '[]');
    if (Array.isArray(parsed)) keyIngredients = parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    keyIngredients = [];
  }
  return {
    key: row.key,
    id: row.id,
    skuId: row.skuId,
    category: row.category as FlavourCategory,
    name: row.name,
    desc: row.description,
    keyIngredients,
    flags: {
      nuts: Boolean(row.flagNuts),
      fruit: Boolean(row.flagFruit),
      alcohol: Boolean(row.flagAlcohol),
      dairy: Boolean(row.flagDairy),
      gluten: Boolean(row.flagGluten),
      coffee: Boolean(row.flagCoffee),
    },
    sortOrder: row.sortOrder,
  };
}

function parseFlags(value: unknown): Record<FlagKey, boolean> | null {
  if (value === undefined || value === null) {
    return { nuts: false, fruit: false, alcohol: false, dairy: false, gluten: false, coffee: false };
  }
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const flags = {} as Record<FlagKey, boolean>;
  for (const key of FLAG_KEYS) {
    const raw = obj[key];
    if (raw === undefined) flags[key] = false;
    else if (typeof raw === 'boolean') flags[key] = raw;
    else return null;
  }
  return flags;
}

function parseKeyIngredients(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const trimmed = item.trim();
    if (trimmed) out.push(trimmed);
    if (out.length > 30) return null;
  }
  return out;
}

function flagsToColumns(flags: Record<FlagKey, boolean>) {
  return {
    flagNuts: flags.nuts ? 1 : 0,
    flagFruit: flags.fruit ? 1 : 0,
    flagAlcohol: flags.alcohol ? 1 : 0,
    flagDairy: flags.dairy ? 1 : 0,
    flagGluten: flags.gluten ? 1 : 0,
    flagCoffee: flags.coffee ? 1 : 0,
  };
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `rm-${base || 'item'}`;
}

async function skuExists(db: DB, id: string): Promise<boolean> {
  const rows = await db.select({ id: skus.id }).from(skus).where(eq(skus.id, id)).limit(1);
  return rows.length > 0;
}

adminIngredientsRoutes.get('/overview', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  const [profileRows, rawList, purchaseList, skuList, recipeRows] = await Promise.all([
    db.select().from(flavourProfiles).orderBy(asc(flavourProfiles.sortOrder), asc(flavourProfiles.key)),
    db.select().from(rawMaterials),
    db.select().from(rawMaterialPurchases).orderBy(desc(rawMaterialPurchases.createdAt)).limit(30),
    db.select().from(skus).orderBy(asc(skus.name)),
    db.select().from(skuRecipes),
  ]);

  const rawMap = new Map(rawList.map((r) => [r.id, r]));
  const linesBySku = new Map<string, RecipeLineSummary[]>();
  for (const recipe of recipeRows) {
    const rm = rawMap.get(recipe.rawMaterialId);
    if (!rm) continue;
    const list = linesBySku.get(recipe.skuId) ?? [];
    list.push({
      rawMaterialId: rm.id,
      rawName: rm.name,
      unit: rm.unit,
      qtyPerUnit: recipe.qtyPerUnit,
      unitCost: rm.weightedAvgCost,
      lineCostIdr: Math.round(recipe.qtyPerUnit * rm.weightedAvgCost),
    });
    linesBySku.set(recipe.skuId, list);
  }

  const recipesBySku: Record<string, RecipeLineSummary[]> = {};
  const skuSummaries = skuList.map((s) => {
    const lines = linesBySku.get(s.id) ?? [];
    recipesBySku[s.id] = lines;
    return {
      id: s.id,
      name: s.name,
      skuType: s.skuType,
      shape: s.shape,
      isMolded: s.isMolded,
      isActive: s.isActive,
      movingAvgCostIdr: s.movingAvgCostIdr,
      nuts: Boolean(s.nuts),
      alcohol: Boolean(s.alcohol),
      recipeLineCount: lines.length,
      estimatedRecipeUnitCostIdr: Math.round(lines.reduce((sum, line) => sum + line.lineCostIdr, 0)),
      recipe: lines,
    };
  });

  return c.json({
    flavourProfiles: profileRows.map(mapProfile),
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
    recipesBySku,
    filters: FLAVOUR_FILTER_META,
    skus: skuSummaries,
  });
});

adminIngredientsRoutes.get('/flavour-profiles/export', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const rows = await db
    .select()
    .from(flavourProfiles)
    .orderBy(asc(flavourProfiles.sortOrder), asc(flavourProfiles.key));
  return c.json({
    version: 1,
    exportedAt: nowIso(),
    filters: FLAVOUR_FILTER_META,
    items: rows.map((row) => {
      const mapped = mapProfile(row);
      return {
        key: mapped.key,
        id: mapped.id,
        skuId: mapped.skuId,
        category: mapped.category,
        name: mapped.name,
        desc: mapped.desc,
        keyIngredients: mapped.keyIngredients,
        flags: mapped.flags,
      };
    }),
  });
});

adminIngredientsRoutes.post('/flavour-profiles', async (c) => {
  const db = getDb(c.env.DB);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const category = trimmedString(body.category);
  if (!(FLAVOUR_CATEGORIES as readonly string[]).includes(category)) {
    return c.json({ error: 'Category must be art_praline, passion_praline, nama, or mendiant.' }, 400);
  }
  const id = trimmedString(body.id);
  if (!id || !SLUG_RE.test(id)) {
    return c.json({ error: 'Identifier must be lowercase letters, digits, and hyphens only.' }, 400);
  }
  const key = `${category}:${id}`;

  const name = trimmedString(body.name);
  if (!name) return c.json({ error: 'Flavour name is required.' }, 400);

  const descRaw = body.desc !== undefined ? body.desc : body.description;
  const desc = typeof descRaw === 'string' ? descRaw.trim() : '';
  if (desc.length > 1000) return c.json({ error: 'Description must be 1000 characters or fewer.' }, 400);

  const keyIngredients = parseKeyIngredients(body.keyIngredients);
  if (!keyIngredients) return c.json({ error: 'Key ingredients must be a list of text labels.' }, 400);

  const flags = parseFlags(body.flags);
  if (!flags) return c.json({ error: 'Dietary flags must be true or false values for the six flags.' }, 400);

  const existing = await db.select({ key: flavourProfiles.key }).from(flavourProfiles).where(eq(flavourProfiles.key, key)).limit(1);
  if (existing.length > 0) {
    return c.json({ error: `Flavour profile ${key} already exists.` }, 400);
  }

  let skuId: string | null = null;
  if (body.skuId !== undefined && body.skuId !== null && body.skuId !== '') {
    skuId = trimmedString(body.skuId);
    if (!skuId || !(await skuExists(db, skuId))) {
      return c.json({ error: 'Linked SKU does not exist.' }, 400);
    }
  }

  let sortOrder = 0;
  if (body.sortOrder !== undefined && body.sortOrder !== null) {
    if (!isInteger(body.sortOrder) || body.sortOrder < 0) {
      return c.json({ error: 'Sort order must be a whole number of zero or more.' }, 400);
    }
    sortOrder = body.sortOrder;
  }

  const ts = nowIso();
  const row: FlavourProfileRow = {
    key,
    id,
    skuId,
    category,
    name,
    description: desc,
    keyIngredientsJson: JSON.stringify(keyIngredients),
    ...flagsToColumns(flags),
    sortOrder,
    updatedAt: ts,
  };
  await db.insert(flavourProfiles).values(row);
  if (skuId) await syncSkuAllergenFlags(db, skuId);

  return c.json(mapProfile(row), 201);
});

adminIngredientsRoutes.patch('/flavour-profiles/:key', async (c) => {
  const db = getDb(c.env.DB);
  const key = c.req.param('key');
  const rows = await db.select().from(flavourProfiles).where(eq(flavourProfiles.key, key)).limit(1);
  const existing = rows[0];
  if (!existing) return c.json({ error: 'Flavour profile not found.' }, 404);

  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const updates: Partial<typeof flavourProfiles.$inferInsert> = { updatedAt: nowIso() };

  if (body.name !== undefined) {
    const name = trimmedString(body.name);
    if (!name) return c.json({ error: 'Flavour name cannot be empty.' }, 400);
    updates.name = name;
  }

  if (body.desc !== undefined || body.description !== undefined) {
    const descRaw = body.desc !== undefined ? body.desc : body.description;
    if (typeof descRaw !== 'string') return c.json({ error: 'Description must be text.' }, 400);
    if (descRaw.trim().length > 1000) return c.json({ error: 'Description must be 1000 characters or fewer.' }, 400);
    updates.description = descRaw.trim();
  }

  if (body.keyIngredients !== undefined) {
    const parsed = parseKeyIngredients(body.keyIngredients);
    if (!parsed) return c.json({ error: 'Key ingredients must be a list of text labels.' }, 400);
    updates.keyIngredientsJson = JSON.stringify(parsed);
  }

  if (body.flags !== undefined) {
    const parsed = parseFlags(body.flags);
    if (!parsed) return c.json({ error: 'Dietary flags must be true or false values for the six flags.' }, 400);
    Object.assign(updates, flagsToColumns(parsed));
  }

  if (body.sortOrder !== undefined) {
    if (!isInteger(body.sortOrder) || body.sortOrder < 0) {
      return c.json({ error: 'Sort order must be a whole number of zero or more.' }, 400);
    }
    updates.sortOrder = body.sortOrder;
  }

  let nextSkuId = existing.skuId;
  if (body.skuId !== undefined) {
    if (body.skuId === null || body.skuId === '') {
      nextSkuId = null;
    } else {
      const candidate = trimmedString(body.skuId);
      if (!candidate || !(await skuExists(db, candidate))) {
        return c.json({ error: 'Linked SKU does not exist.' }, 400);
      }
      nextSkuId = candidate;
    }
    updates.skuId = nextSkuId;
  }

  await db.update(flavourProfiles).set(updates).where(eq(flavourProfiles.key, key));
  if (existing.skuId) await syncSkuAllergenFlags(db, existing.skuId);
  if (nextSkuId && nextSkuId !== existing.skuId) await syncSkuAllergenFlags(db, nextSkuId);

  const fresh = await db.select().from(flavourProfiles).where(eq(flavourProfiles.key, key)).limit(1);
  return c.json(mapProfile(fresh[0] ?? { ...existing, ...updates } as FlavourProfileRow));
});

adminIngredientsRoutes.delete('/flavour-profiles/:key', async (c) => {
  const db = getDb(c.env.DB);
  const key = c.req.param('key');
  const rows = await db.select().from(flavourProfiles).where(eq(flavourProfiles.key, key)).limit(1);
  const existing = rows[0];
  if (!existing) return c.json({ error: 'Flavour profile not found.' }, 404);

  await db.delete(flavourProfiles).where(eq(flavourProfiles.key, key));
  if (existing.skuId) await syncSkuAllergenFlags(db, existing.skuId);

  return c.json({ ok: true, key, skuId: existing.skuId });
});

adminIngredientsRoutes.post('/raw-materials', async (c) => {
  const db = getDb(c.env.DB);
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const name = trimmedString(body.name);
  if (!name) return c.json({ error: 'Raw material name is required.' }, 400);

  const unit = trimmedString(body.unit);
  if (!(RAW_MATERIAL_UNITS as readonly string[]).includes(unit)) {
    return c.json({ error: 'Unit must be g, ml, or pcs.' }, 400);
  }

  if (body.reorderLevel === undefined || body.reorderLevel === null) {
    return c.json({ error: 'Reorder level is required and must be a whole number of zero or more.' }, 400);
  }
  if (!isInteger(body.reorderLevel) || body.reorderLevel < 0) {
    return c.json({ error: 'Reorder level must be a whole number of zero or more.' }, 400);
  }
  const reorderLevel = body.reorderLevel;

  let shelfLifeDays: number | null = null;
  if (body.shelfLifeDays !== undefined && body.shelfLifeDays !== null && body.shelfLifeDays !== '') {
    if (!isInteger(body.shelfLifeDays) || body.shelfLifeDays < 1 || body.shelfLifeDays > 3650) {
      return c.json({ error: 'Shelf life must be a whole number between 1 and 3650 days, or empty for no expiry.' }, 400);
    }
    shelfLifeDays = body.shelfLifeDays;
  }

  let initialUnitCost = 0;
  if (body.initialUnitCost !== undefined && body.initialUnitCost !== null) {
    if (!isInteger(body.initialUnitCost) || body.initialUnitCost < 0) {
      return c.json({ error: 'Initial unit cost must be a whole number of zero or more.' }, 400);
    }
    initialUnitCost = body.initialUnitCost;
  }

  let id = trimmedString(body.id);
  if (id) {
    if (!SLUG_RE.test(id)) {
      return c.json({ error: 'Identifier must be lowercase letters, digits, and hyphens only.' }, 400);
    }
    const dup = await db.select({ id: rawMaterials.id }).from(rawMaterials).where(eq(rawMaterials.id, id)).limit(1);
    if (dup.length > 0) return c.json({ error: `Raw material ${id} already exists.` }, 400);
  } else {
    const base = slugifyName(name);
    id = base;
    for (let n = 2; n < 100; n++) {
      const taken = await db.select({ id: rawMaterials.id }).from(rawMaterials).where(eq(rawMaterials.id, id)).limit(1);
      if (taken.length === 0) break;
      id = `${base}-${n}`;
    }
  }

  const ts = nowIso();
  const row = {
    id,
    name,
    unit,
    stockQty: 0,
    reorderLevel,
    weightedAvgCost: initialUnitCost,
    lastUnitCost: initialUnitCost,
    prevUnitCost: initialUnitCost,
    shelfLifeDays,
    updatedAt: ts,
  };
  await db.insert(rawMaterials).values(row);
  return c.json(row, 201);
});

adminIngredientsRoutes.patch('/raw-materials/:id', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  const rows = await db.select().from(rawMaterials).where(eq(rawMaterials.id, id)).limit(1);
  const existing = rows[0];
  if (!existing) return c.json({ error: 'Raw material not found.' }, 404);

  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);

  const updates: Partial<typeof rawMaterials.$inferInsert> = { updatedAt: nowIso() };

  if (body.name !== undefined) {
    const name = trimmedString(body.name);
    if (!name) return c.json({ error: 'Raw material name cannot be empty.' }, 400);
    updates.name = name;
  }

  if (body.unit !== undefined) {
    const unit = trimmedString(body.unit);
    if (!(RAW_MATERIAL_UNITS as readonly string[]).includes(unit)) {
      return c.json({ error: 'Unit must be g, ml, or pcs.' }, 400);
    }
    updates.unit = unit;
  }

  if (body.reorderLevel !== undefined) {
    if (!isInteger(body.reorderLevel) || body.reorderLevel < 0) {
      return c.json({ error: 'Reorder level must be a whole number of zero or more.' }, 400);
    }
    updates.reorderLevel = body.reorderLevel;
  }

  if (body.shelfLifeDays !== undefined) {
    if (body.shelfLifeDays === null || body.shelfLifeDays === '') {
      updates.shelfLifeDays = null;
    } else if (!isInteger(body.shelfLifeDays) || body.shelfLifeDays < 1 || body.shelfLifeDays > 3650) {
      return c.json({ error: 'Shelf life must be a whole number between 1 and 3650 days, or empty for no expiry.' }, 400);
    } else {
      updates.shelfLifeDays = body.shelfLifeDays;
    }
  }

  await db.update(rawMaterials).set(updates).where(eq(rawMaterials.id, id));
  const fresh = await db.select().from(rawMaterials).where(eq(rawMaterials.id, id)).limit(1);
  return c.json(fresh[0] ?? { ...existing, ...updates });
});

adminIngredientsRoutes.delete('/raw-materials/:id', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  const rows = await db.select().from(rawMaterials).where(eq(rawMaterials.id, id)).limit(1);
  const existing = rows[0];
  if (!existing) return c.json({ error: 'Raw material not found.' }, 404);

  const [recipeRows, purchaseRows, movementRows] = await Promise.all([
    db.select({ id: skuRecipes.id }).from(skuRecipes).where(eq(skuRecipes.rawMaterialId, id)),
    db.select({ id: rawMaterialPurchases.id }).from(rawMaterialPurchases).where(eq(rawMaterialPurchases.rawMaterialId, id)),
    db.select({ id: stockMovements.id }).from(stockMovements).where(eq(stockMovements.rawMaterialId, id)),
  ]);

  const counts = {
    recipes: recipeRows.length,
    purchases: purchaseRows.length,
    movements: movementRows.length,
  };
  if (counts.recipes > 0 || counts.purchases > 0 || counts.movements > 0) {
    const parts: string[] = [];
    if (counts.recipes > 0) parts.push(`${counts.recipes} recipe ${counts.recipes === 1 ? 'line' : 'lines'}`);
    if (counts.purchases > 0) parts.push(`${counts.purchases} purchase ${counts.purchases === 1 ? 'lot' : 'lots'}`);
    if (counts.movements > 0) parts.push(`${counts.movements} stock ${counts.movements === 1 ? 'movement' : 'movements'}`);
    return c.json(
      {
        error: `Cannot delete ${existing.name}: still referenced by ${parts.join(', ')}.`,
        references: counts,
      },
      409
    );
  }

  await db.delete(rawMaterials).where(eq(rawMaterials.id, id));
  return c.json({ ok: true, id });
});

adminIngredientsRoutes.put('/recipes/:skuId', async (c) => {
  const db = getDb(c.env.DB);
  const skuId = c.req.param('skuId');
  const skuRows = await db.select().from(skus).where(eq(skus.id, skuId)).limit(1);
  const sku = skuRows[0];
  if (!sku) return c.json({ error: 'SKU not found.' }, 404);

  const body = await readJsonObject(c);
  if (!body) return c.json({ error: 'Invalid JSON body.' }, 400);
  if (!Array.isArray(body.lines)) {
    return c.json({ error: 'Recipe lines must be a list.' }, 400);
  }

  const seen = new Set<string>();
  const lines: Array<{ rawMaterialId: string; qtyPerUnit: number }> = [];
  for (const raw of body.lines) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return c.json({ error: 'Every recipe line needs a raw material and a positive quantity.' }, 400);
    }
    const line = raw as Record<string, unknown>;
    const rawMaterialId = trimmedString(line.rawMaterialId);
    if (!rawMaterialId) {
      return c.json({ error: 'Every recipe line needs a raw material.' }, 400);
    }
    if (typeof line.qtyPerUnit !== 'number' || !Number.isFinite(line.qtyPerUnit) || line.qtyPerUnit <= 0) {
      return c.json({ error: `Quantity per unit for ${rawMaterialId} must be a positive number.` }, 400);
    }
    if (seen.has(rawMaterialId)) {
      return c.json({ error: `Raw material ${rawMaterialId} appears more than once in this recipe.` }, 400);
    }
    seen.add(rawMaterialId);
    lines.push({ rawMaterialId, qtyPerUnit: line.qtyPerUnit });
  }

  const allRaw = await db.select().from(rawMaterials);
  const rawMap = new Map(allRaw.map((r) => [r.id, r]));
  for (const line of lines) {
    if (!rawMap.has(line.rawMaterialId)) {
      return c.json({ error: `Unknown raw material ${line.rawMaterialId}.` }, 400);
    }
  }

  const ops: BatchQuery[] = [db.delete(skuRecipes).where(eq(skuRecipes.skuId, skuId))];
  for (const line of lines) {
    ops.push(
      db.insert(skuRecipes).values({
        id: uid('rec'),
        skuId,
        rawMaterialId: line.rawMaterialId,
        qtyPerUnit: line.qtyPerUnit,
      })
    );
  }
  await db.batch(ops as [BatchQuery, ...BatchQuery[]]);

  const estimatedUnitCostIdr = Math.round(
    lines.reduce((sum, line) => sum + line.qtyPerUnit * (rawMap.get(line.rawMaterialId)?.weightedAvgCost ?? 0), 0)
  );

  return c.json({
    ok: true,
    skuId,
    lines,
    estimatedUnitCostIdr,
  });
});
