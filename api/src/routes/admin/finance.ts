import { Hono } from 'hono';
import { desc } from 'drizzle-orm';
import { Env, getDb, nowIso, uid } from '../../db/client';
import { financeEntries } from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { requireAdmin } from './middleware';

export const adminFinanceRoutes = new Hono<{ Bindings: Env }>();
adminFinanceRoutes.use('*', requireAdmin);

/**
 * Returns the WITA calendar-day cutoff for a range (7d, 30d, all).
 * Bali is WITA (UTC+8). Cutoff is 00:00 WITA (16:00 UTC previous day) of the target date.
 */
function cutoffForRange(range: string): string {
  const now = new Date();
  const nowWita = new Date(now.getTime() + 8 * 3600_000);
  if (range === '7d') {
    const target = new Date(nowWita);
    target.setUTCDate(target.getUTCDate() - 7);
    target.setUTCHours(-8, 0, 0, 0); // 00:00 WITA = 16:00 UTC previous day
    return target.toISOString();
  }
  if (range === '30d') {
    const target = new Date(nowWita);
    target.setUTCDate(target.getUTCDate() - 30);
    target.setUTCHours(-8, 0, 0, 0);
    return target.toISOString();
  }
  return '1970-01-01T00:00:00.000Z';
}

const VALID_ENTRY_TYPES = ['OPERATING_EXPENSE', 'DELIVERY_VARIANCE'] as const;
const MAX_AMOUNT_IDR = 1_000_000_000; // 1 billion IDR sane upper bound

adminFinanceRoutes.get('/summary', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const range = c.req.query('range') || '30d';
  const cutoff = cutoffForRange(range);

  const all = await db.select().from(financeEntries).orderBy(desc(financeEntries.createdAt));
  const entries = all.filter((e) => e.createdAt >= cutoff);

  const sumType = (t: string) => entries.filter((e) => e.entryType === t).reduce((s, e) => s + e.amountIdr, 0);

  const salesRevenueIdr = sumType('SALES_REVENUE');
  const deliveryRevenueIdr = sumType('DELIVERY_REVENUE');
  const refundsIdr = sumType('REFUND');
  const netSalesIdr = salesRevenueIdr - refundsIdr;
  const cogsSoldIdr = sumType('COGS');
  const grossProfitIdr = netSalesIdr - cogsSoldIdr;
  const grossMarginPct = netSalesIdr > 0 ? Math.round((grossProfitIdr / netSalesIdr) * 1000) / 10 : 0;

  const procurementSpendIdr = sumType('PROCUREMENT');
  const defectLossIdr = sumType('DEFECT_LOSS');
  const spoilageLossIdr = sumType('SPOILAGE_LOSS');
  const operatingExpensesIdr = sumType('OPERATING_EXPENSE');
  const deliveryVarianceIdr = sumType('DELIVERY_VARIANCE');

  // Note: defectLoss is already absorbed into COGS when pralines sell, so Net Operating Profit subtracts spoilage + opex + delivery variance
  const netProfitIdr = grossProfitIdr - spoilageLossIdr - operatingExpensesIdr - deliveryVarianceIdr;
  const netCashflowIdr =
    salesRevenueIdr + deliveryRevenueIdr - refundsIdr - procurementSpendIdr - operatingExpensesIdr - deliveryVarianceIdr;

  return c.json({
    range,
    pnl: {
      salesRevenueIdr,
      deliveryRevenueIdr,
      refundsIdr,
      netSalesIdr,
      cogsSoldIdr,
      grossProfitIdr,
      grossMarginPct,
      procurementSpendIdr,
      defectLossIdr,
      spoilageLossIdr,
      operatingExpensesIdr,
      deliveryVarianceIdr,
      netProfitIdr,
      netCashflowIdr,
    },
    entries,
  });
});

adminFinanceRoutes.post('/expenses', async (c) => {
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
  const entryType = b.entryType;
  const category = b.category;
  const description = b.description;
  const amountIdr = b.amountIdr;

  if (entryType !== undefined && !VALID_ENTRY_TYPES.includes(entryType as typeof VALID_ENTRY_TYPES[number])) {
    return c.json({ error: `Invalid entryType. Must be one of: ${VALID_ENTRY_TYPES.join(', ')}` }, 400);
  }
  if (typeof category !== 'string' || !category.trim()) {
    return c.json({ error: 'Category must be a non-empty string.' }, 400);
  }
  if (typeof description !== 'string' || !description.trim()) {
    return c.json({ error: 'Description must be a non-empty string.' }, 400);
  }
  if (typeof amountIdr !== 'number' || !Number.isFinite(amountIdr) || !Number.isInteger(amountIdr) || amountIdr <= 0 || amountIdr > MAX_AMOUNT_IDR) {
    return c.json({ error: `Amount must be a positive integer (max ${MAX_AMOUNT_IDR.toLocaleString()}).` }, 400);
  }

  const id = uid('fin');
  await db.insert(financeEntries).values({
    id,
    entryType: entryType === 'DELIVERY_VARIANCE' ? 'DELIVERY_VARIANCE' : 'OPERATING_EXPENSE',
    direction: 'OUTFLOW',
    amountIdr: Math.round(amountIdr),
    referenceType: 'manual',
    referenceId: null,
    category: category.trim(),
    description: description.trim(),
    createdAt: nowIso(),
  });

  return c.json({ ok: true, id }, 201);
});

adminFinanceRoutes.get('/export.csv', async (c) => {
  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);
  const range = c.req.query('range') || '30d';
  const cutoff = cutoffForRange(range);

  const all = await db.select().from(financeEntries).orderBy(desc(financeEntries.createdAt));
  const entries = all.filter((e) => e.createdAt >= cutoff);

  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Date', 'Entry Type', 'Direction', 'Category', 'Description', 'Reference', 'Amount (IDR)'].join(',');
  const rows = entries.map((e) =>
    [e.createdAt, e.entryType, e.direction, e.category, e.description, e.referenceId || '', e.amountIdr].map(esc).join(',')
  );

  const rangeLabel = range === 'all' ? 'all-time' : range;
  return new Response([header, ...rows].join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="louis-aline-finance-${rangeLabel}.csv"`,
    },
  });
});
