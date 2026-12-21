import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { cleanLedgerText, formatRp, statusMeta } from '../../lib/format';
import { ExpiryReport, ExpiryReportRow, OrderRecord } from '../../types';
import { ADMIN_PRIMARY_BUTTON, FOCUS_RING as FOCUS } from '../../components/ui/admin';
import { AdminChartTooltip } from '../../components/ui/chart';

// Custom tick component with tabular numerals (DESIGN.md §4 guardrail)
function TabularTick(props: {
  x: number;
  y: number;
  payload: { value: string | number };
  orientation: 'top' | 'bottom' | 'left' | 'right';
  [key: string]: unknown;
}) {
  const { x, y, payload, orientation } = props;
  return (
    <text
      x={x}
      y={y}
      textAnchor={orientation === 'left' ? 'end' : orientation === 'right' ? 'start' : 'middle'}
      dominantBaseline="central"
      fontSize={12}
      fill="#5C4640"
      style={{ fontVariantNumeric: 'lining-nums tabular-nums', fontFamily: '"Poppins", system-ui, sans-serif' } as React.CSSProperties}
    >
      {payload.value}
    </text>
  );
}

type TickComponent = (props: {
  x: number;
  y: number;
  payload: { value: string | number };
  orientation: 'top' | 'bottom' | 'left' | 'right';
}) => React.ReactElement<SVGElement>;

interface AnalyticsPayload {
  range: string;
  marginPressureThresholdPct?: number;
  kpis: {
    grossRevenueIdr: number;
    deliveryRevenueIdr: number;
    totalCogsIdr: number;
    grossProfitIdr: number;
    grossMarginPct: number;
    defectLossIdr: number;
    spoilageLossIdr: number;
    operatingExpensesIdr: number;
    netProfitIdr: number;
    paidOrdersCount: number;
    failedOrdersCount: number;
    expiredOrdersCount: number;
    pendingOrdersCount: number;
    toPackCount: number;
    paymentConversionPct: number;
    avgOrderValueIdr: number;
    kitchenYieldRatePct: number;
  };
  dailySeries: Array<{ date: string; revenue: number; profit: number; orders: number }>;
  topFlavors: Array<{ skuId: string; name: string; line: string; qty: number }>;
  orderSourceMix: Array<{ name: string; count: number; revenue: number }>;
  boxSizeMix: Array<{ name: string; count: number; revenue: number }>;
  defectByShape: Array<{ shape: string; good: number; defect: number; defectRatePct: number; defectCostIdr: number }>;
  alerts: {
    lowStockSkus: Array<{ id: string; name: string; category: string; available: number; reorderLevel: number }>;
    lowStockRaw: Array<{ id: string; name: string; available: number; unit: string; reorderLevel: number }>;
    marginPressureAlerts: Array<{
      kind?: 'box' | 'package';
      boxId: string;
      boxName: string;
      priceIdr: number;
      estCogsIdr: number;
      marginPct: number;
    }>;
    awaitingPacking?: Array<{
      id: string;
      orderCode: string;
      customerName: string;
      totalIdr: number;
      createdAt: string;
    }>;
    expiry?: {
      expiringSoon: number;
      expired: number;
      asOf: string;
    };
  };
}

/**
 * DESIGN.md R-25 chart ramp. The donut uses a Core-first order: espresso, soft cocoa, gold, then
 * muted semantic tones, always separated by the 2px #FFFFFF stroke so no two warm fills touch.
 */
const CHART = {
  one: '#2F140D',
  two: '#9E6E24',
  three: '#4D2B22',
  four: '#9B867B',
  five: '#E6DDD6',
};

/** Paid-orders donut: three fills that stay mostly Core + gold. */
const PIE_COLORS = [CHART.one, CHART.two, CHART.three, CHART.four, CHART.five];

const AXIS_TICK_STYLE = {
  fontSize: 12,
  fill: '#5C4640',
  fontFamily: '"Poppins", system-ui, sans-serif',
  fontVariantNumeric: 'lining-nums tabular-nums',
};

const RANGE_OPTIONS: Array<{ id: '7d' | '30d' | 'all'; label: string }> = [
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

/** One panel-title size on the overview: 20px Semibold (S5). */
const SECTION_H2 = 'text-xl font-semibold text-[#2F140D]';
const LINK =
  'text-sm text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] whitespace-nowrap shrink-0 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2';
/** Quiet text link used in panel footers; ends with a 16px vector ArrowRight. */
const FOOTER_LINK =
  'text-sm text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] inline-flex items-center gap-1 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2';

/** White panel: 1px hairline, 10px radius, soft card shadow on the muted canvas. */
const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';

/** Chart grid: hairline #E6DDD6, explicit dash so Recharts default grey never shows (S10). */
const CHART_GRID = { stroke: '#E6DDD6', strokeDasharray: '3 3' } as const;

/** Status dot on our semantic palette, never a tinted box. */
const DOT = {
  warning: 'bg-[#8E5E1E]',
  danger: 'bg-[#8A2B36]',
  info: 'bg-[#335368]',
  success: 'bg-[#356343]',
};

/** Action verb per order status: only a PAID order is packable (S7). */
function orderActionLabel(status: string): string {
  if (status === 'PAID') return 'Start Packing';
  if (status === 'PACKING' || status === 'READY') return 'View Packing';
  return 'View Order';
}

/** Whole days between today and an ISO date; null when the date is missing. */
function daysUntil(iso: string): number {
  const target = new Date(`${iso}T00:00:00`).getTime();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - start) / 86_400_000);
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Greeting uses the first word of the signed-in name; role switch in the sidebar changes it. */
function readStaffName(): string {
  try {
    const raw = sessionStorage.getItem('la_admin_token') || localStorage.getItem('la_admin_token');
    if (!raw) return 'there';
    const payload = JSON.parse(atob(raw.split('.')[1] ?? ''));
    const name = String(payload.name ?? payload.sub ?? '').split(' (')[0].split(' ')[0];
    return name || 'there';
  } catch {
    return 'there';
  }
}

export function AdminDashboardPage() {
  const [range, setRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [expiryLots, setExpiryLots] = useState<ExpiryReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<AnalyticsPayload>(`/api/admin/analytics?range=${range}`, { admin: true }),
      apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders', { admin: true }),
      apiFetch<ExpiryReport>('/api/admin/expiry?horizon=7', { admin: true }),
    ])
      .then(([analytics, ordersPayload, expiryReport]) => {
        if (cancelled) return;
        setData(analytics);
        setRecentOrders(ordersPayload.orders.slice(0, 6));
        setExpiryLots(expiryReport.lots);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load overview.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);

  if (!data) {
    if (loading) {
      return (
        <div className="py-24 text-center">
          <p className="text-sm text-[#5C4640]">Loading overview...</p>
        </div>
      );
    }
    return (
      <div className="py-24 text-center space-y-4">
        <h1 className="font-semibold text-[#2F140D]">Unable to load overview</h1>
        <p role="alert" className="text-sm text-[#8A2B36]">
          {error ?? 'Unable to load overview.'}
        </p>
        <button
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          className={`px-6 py-2.5 ${ADMIN_PRIMARY_BUTTON}`}
        >
          Try Again
        </button>
      </div>
    );
  }

  const { kpis, alerts } = data;
  const lowStockCount = alerts.lowStockSkus.length + alerts.lowStockRaw.length;
  const awaitingPacking = alerts.awaitingPacking ?? [];
  const expiry = alerts.expiry ?? { expiringSoon: 0, expired: 0, asOf: '' };
  const expiryAlertCount = expiry.expiringSoon + expiry.expired;
  const marginThresholdPct = data.marginPressureThresholdPct ?? 48;
  const sourceTotal = data.orderSourceMix.reduce((sum, s) => sum + s.count, 0);
  const hasAlertStrip =
    alerts.lowStockSkus.length > 0 ||
    alerts.lowStockRaw.length > 0 ||
    alerts.marginPressureAlerts.length > 0 ||
    awaitingPacking.length > 0 ||
    expiryAlertCount > 0;
  const visibleLowStockSkus = alerts.lowStockSkus.slice(0, 3);
  const visibleLowStockRaw = alerts.lowStockRaw.slice(0, 3);
  const hiddenStockCount =
    alerts.lowStockSkus.length - visibleLowStockSkus.length + (alerts.lowStockRaw.length - visibleLowStockRaw.length);
  const visibleMarginAlerts = alerts.marginPressureAlerts.slice(0, 3);
  const hiddenMarginCount = alerts.marginPressureAlerts.length - visibleMarginAlerts.length;
  const visiblePackingOrders = awaitingPacking.slice(0, 3);
  const hiddenPackingCount = awaitingPacking.length - visiblePackingOrders.length;
  // Lot-level expiring rows, soonest first, expired lots pinned to the top.
  const expiringLots = expiryLots
    .filter((lot) => lot.status === 'expired' || /^Leftover expected/.test(lot.recommendation))
    .sort((a, b) => (a.expiryDate ?? '').localeCompare(b.expiryDate ?? ''));
  const visibleExpiringLots = expiringLots.slice(0, 3);
  const hiddenExpiryCount = expiryAlertCount - visibleExpiringLots.length;
  const staffName = readStaffName();

  // S8: one plain sentence naming the first task on this screen.
  const nextTask =
    awaitingPacking.length > 0
      ? `${awaitingPacking.length} paid ${awaitingPacking.length === 1 ? 'order waits' : 'orders wait'} for packing`
      : lowStockCount > 0
        ? `${lowStockCount} ${lowStockCount === 1 ? 'item is' : 'items are'} below reorder level`
        : expiryAlertCount > 0
          ? `${expiryAlertCount} ${expiryAlertCount === 1 ? 'lot is' : 'lots are'} past or near expiry`
          : null;
  const nextTaskTo = awaitingPacking.length > 0 ? '/admin/orders' : lowStockCount > 0 ? '/admin/inventory' : '/admin/expiry';

  return (
    <div className="space-y-6">
      {/* Greeting header: who + what needs doing first left (S8), date range right. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-semibold text-[#2F140D]">
            {greeting()}, {staffName}
          </h1>
          <p className="text-sm text-[#5C4640] mt-1">
            {nextTask ? (
              <>
                <Link
                  to={nextTaskTo}
                  className="text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] transition-colors rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
                >
                  {nextTask}
                </Link>
                . Everything else is quiet.
              </>
            ) : (
              'Nothing needs packing or restocking right now.'
            )}
          </p>
        </div>

        <nav aria-label="Date range" className="flex items-center gap-6">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`pb-2 text-sm border-b-2 transition-colors whitespace-nowrap cursor-pointer ${FOCUS} ${
                range === opt.id
                  ? 'border-[#2F140D] text-[#2F140D] font-semibold'
                  : 'border-transparent text-[#5C4640] hover:text-[#2F140D]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </nav>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 bg-[#F5EFEA] px-4 py-3 rounded-[6px]"
        >
          <p className="text-sm text-[#2F140D] inline-flex items-start gap-2.5">
            <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
            <span>
              {error} <span className="text-[#5C4640]">Showing the last loaded data.</span>
            </span>
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
          >
            Try Again
          </button>
        </div>
      )}

      {/* KPI cards: 4 across; Low Stock carries the gold top rule and the only 5xl number (S1). */}
      <section aria-label="Key metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/admin/inventory"
          className={`group block p-5 border-t-[3px] border-t-[#9E6E24] ${PANEL} ${FOCUS} transition-colors hover:bg-[#F5EFEA]/50`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-[#5C4640]">Low Stock Items</span>
            <span className="text-[13px] font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4">
              Review
            </span>
          </div>
          <div className="mt-3 text-5xl font-semibold leading-none text-[#2F140D] tabular-price">
            {lowStockCount}
          </div>
          <div className="mt-3 text-sm text-[#5C4640]">
            {lowStockCount === 0 ? 'All items above reorder level.' : 'Below reorder level today'}
          </div>
        </Link>

        <div className={`p-5 ${PANEL}`}>
          <div className="text-sm text-[#5C4640]">Gross Revenue (Paid)</div>
          <div className="mt-3 text-2xl font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
            {formatRp(kpis.grossRevenueIdr)}
          </div>
          <div className="mt-2 text-sm text-[#5C4640] tabular-price">
            Delivery fees {formatRp(kpis.deliveryRevenueIdr)}
          </div>
        </div>

        <div className={`p-5 ${PANEL}`}>
          <div className="text-sm text-[#5C4640]">Net Profit &amp; Gross Margin %</div>
          <div className="mt-3 text-2xl font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
            {formatRp(kpis.netProfitIdr)}
          </div>
          <div className="mt-2 text-sm text-[#5C4640] tabular-price">Gross margin {kpis.grossMarginPct}%</div>
        </div>

        <div className={`p-5 ${PANEL}`}>
          <div className="text-sm text-[#5C4640]">Paid Orders &amp; AOV</div>
          <div className="mt-3 text-2xl font-semibold text-[#2F140D] tabular-price">{kpis.paidOrdersCount}</div>
          <div className="mt-2 text-sm text-[#5C4640] tabular-price">
            Avg order {formatRp(kpis.avgOrderValueIdr)}
          </div>
        </div>
      </section>

      {/* Two quieter KPIs, kept from the six-KPI brief. */}
      <section
        aria-label="Payment and kitchen rates"
        className={`grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E6DDD6] ${PANEL}`}
      >
        <div className="px-5 py-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-sm text-[#5C4640]">Payment Conversion Rate</span>
          <span className="text-sm text-[#5C4640] tabular-price">
            {kpis.paidOrdersCount} paid vs {kpis.failedOrdersCount + kpis.expiredOrdersCount} failed or expired
          </span>
          <span className="ml-auto text-xl font-semibold text-[#2F140D] tabular-price w-full sm:w-auto">
            {kpis.paymentConversionPct}%
          </span>
        </div>
        <div className="px-5 py-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-sm text-[#5C4640]">Kitchen Yield Rate</span>
          <span className="text-sm text-[#5C4640] tabular-price">
            Defect cost {formatRp(kpis.defectLossIdr)}
          </span>
          <span className="ml-auto text-xl font-semibold text-[#2F140D] tabular-price w-full sm:w-auto">
            {kpis.kitchenYieldRatePct}%
          </span>
        </div>
      </section>

      {/* Today's priorities: three panels, each with one 8px status dot in the heading — no coloured rules, no tinted fills (S2). */}
      {hasAlertStrip && (
        <section aria-label="Today's priorities" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Expiring soon — warning dot */}
          <div className={`${PANEL} p-5 flex flex-col`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={SECTION_H2}>Expiring soon</h2>
            </div>
            <p className="text-sm text-[#5C4640] mt-0.5 mb-2">Lots with leftovers expected in the next 7 days.</p>
            {expiringLots.length === 0 ? (
              <p className="text-sm text-[#5C4640]">No lots past or near expiry.</p>
            ) : (
              <ul className="divide-y divide-[#E6DDD6] text-sm">
                {visibleExpiringLots.map((lot) => {
                  const days = lot.expiryDate ? daysUntil(lot.expiryDate) : null;
                  const isExpired = lot.status === 'expired';
                  return (
                    <li key={`${lot.kind}-${lot.lotId}`} className="py-3 flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-medium text-[#2F140D] truncate">{lot.name}</span>
                        <span className="block text-xs text-[#5C4640] tabular-price truncate">
                          {lot.remainingQty} {lot.unit} left
                          {isExpired ? '' : ` · ${lot.projectedLeftover} ${lot.unit} leftover`}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-[#2F140D] whitespace-nowrap shrink-0 tabular-price">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${isExpired ? DOT.danger : DOT.warning}`} aria-hidden="true" />
                        {isExpired ? 'Expired' : days === 0 ? 'Today' : days != null ? `${days} ${days === 1 ? 'day' : 'days'}` : 'Soon'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <Link to="/admin/expiry" className={`${FOOTER_LINK} mt-auto pt-4`}>
              Open Expiry {hiddenExpiryCount > 0 ? `(${hiddenExpiryCount} more)` : ''}
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {/* Low stock — danger dot */}
          <div className={`${PANEL} p-5 flex flex-col`}>
            <h2 className={SECTION_H2}>Low stock</h2>
            <p className="text-sm text-[#5C4640] mt-0.5 mb-2">Finished goods below their reorder level.</p>
            {lowStockCount === 0 ? (
              <p className="text-sm text-[#5C4640]">
                All finished goods and raw materials are above their reorder levels.
              </p>
            ) : (
              <ul className="divide-y divide-[#E6DDD6] text-sm">
                {visibleLowStockSkus.map((s) => (
                  <li key={s.id} className="py-3 flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium text-[#2F140D] truncate">{s.name}</span>
                      <span className="block text-xs text-[#5C4640] tabular-price">
                        {s.available} left / reorder at {s.reorderLevel}
                      </span>
                    </span>
                    <Link
                      to="/admin/inventory"
                      className="text-[13px] font-medium text-[#2F140D] border border-[#9B867B] rounded-[6px] px-3 py-2 min-h-[36px] inline-flex items-center hover:bg-[#F5EFEA] transition-colors shrink-0 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
                    >
                      Restock
                    </Link>
                  </li>
                ))}
                {visibleLowStockRaw.map((r) => (
                  <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium text-[#2F140D] truncate">{r.name}</span>
                      <span className="block text-xs text-[#5C4640] tabular-price">
                        {r.available} {r.unit} / reorder at {r.reorderLevel} {r.unit}
                      </span>
                    </span>
                    <Link
                      to="/admin/inventory"
                      className="text-[13px] font-medium text-[#2F140D] border border-[#9B867B] rounded-[6px] px-3 py-2 min-h-[36px] inline-flex items-center hover:bg-[#F5EFEA] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
                    >
                      Restock
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/admin/inventory" className={`${FOOTER_LINK} mt-auto pt-4`}>
              Review Inventory {hiddenStockCount > 0 ? `(${hiddenStockCount} more)` : ''}
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {/* Awaiting packing — info dot */}
          <div className={`${PANEL} p-5 flex flex-col`}>
            <h2 className={SECTION_H2}>Awaiting Packing</h2>
            <p className="text-sm text-[#5C4640] mt-0.5 mb-2">Paid orders ready for the kitchen.</p>
            {awaitingPacking.length === 0 ? (
              <p className="text-sm text-[#5C4640]">No paid orders waiting for packing.</p>
            ) : (
              <ul className="divide-y divide-[#E6DDD6] text-sm">
                {visiblePackingOrders.map((o) => (
                  <li key={o.id} className="py-3 flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium text-[#2F140D] tabular-price truncate">{o.orderCode}</span>
                      <span className="block text-xs text-[#5C4640] truncate">
                        {cleanLedgerText(o.customerName)} · {formatRp(o.totalIdr)}
                      </span>
                    </span>
                    <Link
                      to={`/admin/orders?order=${encodeURIComponent(o.orderCode)}`}
                      className="text-[13px] font-medium text-white bg-[#2F140D] hover:bg-[#421E14] rounded-[6px] px-3 py-2 min-h-[36px] inline-flex items-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
                    >
                      Start Packing
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/admin/orders" className={`${FOOTER_LINK} mt-auto pt-4`}>
              Open Orders {hiddenPackingCount > 0 ? `(${hiddenPackingCount} more)` : ''}
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {/* Margin watch: the one remaining alert list, as a quiet hairline strip. */}
      {alerts.marginPressureAlerts.length > 0 && (
        <section className={`${PANEL} px-5 py-4`} aria-label="Margin watch">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className={SECTION_H2}>Margin Watch</h2>
              <p className="text-sm text-[#5C4640]">Boxes below {marginThresholdPct}% gross margin.</p>
            </div>
            <Link to="/admin/studio" className={LINK}>
              Open Box Studio
            </Link>
          </div>
          <ul className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-x-8 divide-y sm:divide-y-0 divide-[#E6DDD6] text-sm">
            {visibleMarginAlerts.map((m) => (
              <li key={`${m.kind ?? 'box'}-${m.boxId}`} className="py-2 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-[#2F140D] truncate">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${DOT.danger}`} aria-hidden="true" />
                  <span className="truncate">{m.boxName}</span>
                </span>
                <span className="tabular-price font-semibold text-[#2F140D] whitespace-nowrap shrink-0">
                  {m.marginPct}%
                </span>
              </li>
            ))}
          </ul>
          {hiddenMarginCount > 0 && (
            <Link to="/admin/studio" className={`${FOOTER_LINK} mt-1`}>
              +{hiddenMarginCount} more boxes
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </section>
      )}

      {/* Charts: sales vs profit wide left, order source donut narrow right. */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-8 min-w-0 p-5 ${PANEL}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className={SECTION_H2}>Is revenue covering gross profit?</h2>
              <p className="text-sm text-[#5C4640] mt-0.5">Daily sales compared to gross profit in IDR.</p>
              <div className="mt-3 text-2xl font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                {formatRp(kpis.grossRevenueIdr)}
              </div>
            </div>
            <div className="flex items-center gap-5 text-sm text-[#5C4640]">
              <span className="inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#2F140D]" aria-hidden="true" /> Revenue
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#9B867B]" aria-hidden="true" /> Gross Profit
              </span>
            </div>
          </div>
          <div className="h-64 mt-4">
            {data.dailySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <p className="text-sm text-[#5C4640]">No paid sales in this period.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailySeries}>
                  <CartesianGrid {...CHART_GRID} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={AXIS_TICK_STYLE}
                    axisLine={{ stroke: '#E6DDD6' }}
                    tickLine={false}
                    tickFormatter={(d: string) => d.slice(5)}
                  />
                  <YAxis
                    tick={AXIS_TICK_STYLE}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip content={<AdminChartTooltip valueFormatter={(val) => formatRp(Number(val))} />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke={CHART.one}
                    fill="none"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    name="Gross Profit"
                    stroke={CHART.four}
                    fill="none"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className={`lg:col-span-4 min-w-0 p-5 flex flex-col ${PANEL}`}>
          <h2 className={SECTION_H2}>Where are paid orders coming from?</h2>
          <p className="text-sm text-[#5C4640] mt-0.5">Catalog, swapped boxes, and custom boxes.</p>
          {sourceTotal === 0 ? (
            <div className="h-48 flex items-center justify-center">
              <p className="text-sm text-[#5C4640]">No paid orders in this period.</p>
            </div>
          ) : (
            <>
              <div className="relative h-48 mt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.orderSourceMix}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    >
                      {data.orderSourceMix.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<AdminChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-semibold text-[#2F140D] tabular-price">{sourceTotal}</span>
                  <span className="text-xs text-[#5C4640]">paid orders</span>
                </div>
              </div>
              <div className="divide-y divide-[#E6DDD6] mt-auto text-sm">
                {data.orderSourceMix.map((s, idx) => (
                  <div key={s.name} className="flex items-center justify-between py-2.5 gap-3">
                    <span className="inline-flex items-center gap-2 text-[#2F140D] truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{s.name}</span>
                    </span>
                    <span className="text-[#5C4640] tabular-price whitespace-nowrap shrink-0">
                      {s.count} · {formatRp(s.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Recent Orders Table */}
      <section aria-labelledby="recent-orders-heading" className={`${PANEL} p-5`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-2">
          <h2 id="recent-orders-heading" className={SECTION_H2}>
            Recent Orders
          </h2>
          <Link to="/admin/orders" className={FOOTER_LINK}>
            View All Orders
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[#E6DDD6] text-[#5C4640]">
                <th scope="col" className="py-3.5 pr-4 font-medium whitespace-nowrap">
                  Order Code
                </th>
                <th scope="col" className="py-3.5 px-4 font-medium whitespace-nowrap">
                  Customer
                </th>
                <th scope="col" className="py-3.5 px-4 font-medium whitespace-nowrap">
                  Area
                </th>
                <th scope="col" className="py-3.5 px-4 font-medium whitespace-nowrap">
                  Items
                </th>
                <th scope="col" className="py-3.5 px-4 font-medium whitespace-nowrap">
                  Status
                </th>
                <th scope="col" className="py-3.5 px-4 font-medium text-right whitespace-nowrap">
                  Total
                </th>
                <th scope="col" className="py-3.5 pl-4 font-medium text-right whitespace-nowrap">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD6]">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5C4640]">
                    No orders found.
                  </td>
                </tr>
              ) : (
                recentOrders.map((order) => {
                  const meta = statusMeta(order.status);
                  const itemCount = order.items.reduce((sum, it) => sum + it.qty, 0);
                  const actionLabel = orderActionLabel(order.status);
                  return (
                    <tr key={order.id} className="hover:bg-[#F5EFEA]/60 transition-colors">
                      <th
                        scope="row"
                        className="py-3.5 pr-4 font-medium text-[#2F140D] tabular-price whitespace-nowrap"
                      >
                        {order.orderCode}
                      </th>
                      <td className="py-3.5 px-4 text-[#2F140D] whitespace-nowrap">
                        {cleanLedgerText(order.customerName)}
                      </td>
                      <td className="py-3.5 px-4 text-[#5C4640] whitespace-nowrap">
                        {cleanLedgerText(order.deliveryArea || 'Self-Pickup')}
                      </td>
                      <td className="py-3.5 px-4 text-[#5C4640] tabular-price whitespace-nowrap">
                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 text-[#2F140D]">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                        {formatRp(order.totalIdr)}
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                        <Link
                          to={`/admin/orders?order=${encodeURIComponent(order.orderCode)}`}
                          className={LINK}
                        >
                          {actionLabel}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Drink pairs: which pralines sell best, which molds lose yield. */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`min-w-0 p-5 ${PANEL}`}>
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className={SECTION_H2}>Which pralines sell best?</h2>
              <p className="text-sm text-[#5C4640] mt-0.5">Units sold across all gift boxes.</p>
            </div>
            <Link to="/admin/inventory" className={LINK}>
              Plan Batch
            </Link>
          </div>
          <div className="h-64 mt-3">
            {data.topFlavors.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <p className="text-sm text-[#5C4640]">No praline sales in this period.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topFlavors} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid {...CHART_GRID} horizontal={false} />
                  <XAxis type="number" tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={160}
                    tick={TabularTick as TickComponent}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<AdminChartTooltip />} />
                  <Bar dataKey="qty" name="Units Sold" fill={CHART.one} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className={`min-w-0 p-5 ${PANEL}`}>
          <div>
            <h2 className={SECTION_H2}>Which molds lose the most yield?</h2>
            <p className="text-sm text-[#5C4640] mt-0.5">Yield loss percentage across polycarbonate molds.</p>
          </div>
          <div className="h-64 mt-3">
            {data.defectByShape.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <p className="text-sm text-[#5C4640]">No production batches in this period.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.defectByShape}>
                  <CartesianGrid {...CHART_GRID} vertical={false} />
                  <XAxis
                    dataKey="shape"
                    tick={TabularTick as TickComponent}
                    axisLine={{ stroke: '#E6DDD6' }}
                    tickLine={false}
                  />
                  <YAxis tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip content={<AdminChartTooltip valueFormatter={(val) => `${Number(val)}%`} />} />
                  <Bar dataKey="defectRatePct" name="Defect Rate %" fill={CHART.three} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
