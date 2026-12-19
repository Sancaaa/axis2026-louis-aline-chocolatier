import { eq } from 'drizzle-orm';
import { DB, nowIso } from '../db/client';
import { flavourProfiles, skus } from '../db/schema';

/**
 * A finished SKU's `nuts` and `alcohol` disclosures are the OR of the same flags across every
 * Flavour Profile linked to it, so a box SKU shared by several flavours warns about any of them.
 */
export interface AllergenFlags {
  nuts: boolean;
  alcohol: boolean;
}

interface ProfileFlagRow {
  flagNuts: number;
  flagAlcohol: number;
}

/** Pure OR-aggregation shared by every caller that recomputes a SKU's allergen flags. */
export function aggregateAllergenFlags(linked: ProfileFlagRow[]): AllergenFlags {
  return {
    nuts: linked.some((p) => Boolean(p.flagNuts)),
    alcohol: linked.some((p) => Boolean(p.flagAlcohol)),
  };
}

/**
 * Recalculates one finished SKU's `nuts` and `alcohol` flags from every Flavour Profile linked to it.
 * When no profiles remain linked, both flags reset to 0 so a deleted allergen cannot linger.
 */
export async function syncSkuAllergenFlags(db: DB, skuId: string): Promise<void> {
  const linked = await db.select().from(flavourProfiles).where(eq(flavourProfiles.skuId, skuId));
  const flags = aggregateAllergenFlags(linked);
  await db
    .update(skus)
    .set({ nuts: flags.nuts ? 1 : 0, alcohol: flags.alcohol ? 1 : 0, updatedAt: nowIso() })
    .where(eq(skus.id, skuId));
}

/**
 * Seed-path recalculation for every SKU that has at least one linked Flavour Profile.
 * Profiles are inserted with raw D1 statements during seeding, so this runs afterwards to keep
 * the seeded SKU flags identical to what the admin routes would produce. SKUs with no linked
 * profile are left untouched: their flags are set deliberately, not derived.
 */
export async function syncSeededSkuAllergenFlags(d1: D1Database): Promise<void> {
  const rows = await d1
    .prepare('SELECT sku_id, flag_nuts, flag_alcohol FROM flavour_profiles WHERE sku_id IS NOT NULL')
    .all<{ sku_id: string; flag_nuts: number; flag_alcohol: number }>();

  const bySku = new Map<string, ProfileFlagRow[]>();
  for (const row of rows.results ?? []) {
    const list = bySku.get(row.sku_id) ?? [];
    list.push({ flagNuts: row.flag_nuts, flagAlcohol: row.flag_alcohol });
    bySku.set(row.sku_id, list);
  }
  if (bySku.size === 0) return;

  const now = nowIso();
  const stmt = d1.prepare('UPDATE skus SET nuts = ?, alcohol = ?, updated_at = ? WHERE id = ?');
  await d1.batch(
    Array.from(bySku.entries()).map(([skuId, linked]) => {
      const flags = aggregateAllergenFlags(linked);
      return stmt.bind(flags.nuts ? 1 : 0, flags.alcohol ? 1 : 0, now, skuId);
    })
  );
}
