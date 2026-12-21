import React, { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import { Download, Plus, RefreshCw, Search, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, getAdminToken, getApiUrl } from '../../lib/api';
import { cleanLedgerText, formatRp, formatShortDate } from '../../lib/format';
import {
  ADMIN_INPUT,
  ADMIN_PRIMARY_BUTTON,
  ADMIN_SECONDARY_BUTTON,
  FOCUS_RING,
} from '../../components/ui/admin';
import { AdminChartTooltip } from '../../components/ui/chart';
import { AdminSelect } from '../../components/ui/select';
import { DatePicker } from '../../components/ui/date-picker';
import { Dialog } from '../../components/ui/overlay';

interface FinanceSummary {
  range: string;
  pnl: {
    salesRevenueIdr: number;
    deliveryRevenueIdr: number;
    refundsIdr: number;
    netSalesIdr: number;
    cogsSoldIdr: number;
    grossProfitIdr: number;
    grossMarginPct: number;
    procurementSpendIdr: number;
    defectLossIdr: number;
    spoilageLossIdr: number;
    operatingExpensesIdr: number;
    deliveryVarianceIdr: number;
    netProfitIdr: number;
    netCashflowIdr: number;
  };
  entries: Array<{
    id: string;
    entryType: string;
    direction: string;
    amountIdr: number;
    referenceId: string | null;
    category: string;
    description: string;
    createdAt: string;
  }>;
}

const ENTRY_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All Types' },
  { value: 'SALES_REVENUE', label: 'Product Sales' },
  { value: 'DELIVERY_REVENUE', label: 'Delivery Fee' },
  { value: 'COGS', label: 'Cost of Goods' },
  { value: 'REFUND', label: 'Refund' },
  { value: 'PROCUREMENT', label: 'Ingredient Purchase' },
  { value: 'DEFECT_LOSS', label: 'Defect Loss' },
  { value: 'SPOILAGE_LOSS', label: 'Spoilage Loss' },
  { value: 'OPERATING_EXPENSE', label: 'Operating Expense' },
  { value: 'DELIVERY_VARIANCE', label: 'Delivery Variance' },
];

/** DESIGN.md chart ramp. */
const CHART = {
  one: '#2F140D',
  two: '#9E6E24',
  three: '#6B232D',
  four: '#356343',
  five: '#335368',
};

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

const ENTRY_TYPE_LABELS: Record<string, string> = {
  SALES_REVENUE: 'Product Sales',
  DELIVERY_REVENUE: 'Delivery Fee',
  COGS: 'Cost of Goods',
  REFUND: 'Refund',
  PROCUREMENT: 'Ingredient Purchase',
  DEFECT_LOSS: 'Defect Loss',
  SPOILAGE_LOSS: 'Spoilage Loss',
  OPERATING_EXPENSE: 'Operating Expense',
  DELIVERY_VARIANCE: 'Delivery Variance',
};

function formatEntryType(type: string): string {
  return ENTRY_TYPE_LABELS[type] || type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Ledger direction dot colours (semantic, 8px only). */
function directionDot(direction: string): string {
  if (direction === 'INFLOW') return 'bg-[#356343]';
  if (direction === 'OUTFLOW') return 'bg-[#8A2B36]';
  return 'bg-[#335368]';
}

function formatSigned(direction: string, amount: number): string {
  const prefix = direction === 'INFLOW' ? '+' : direction === 'OUTFLOW' ? '-' : '';
  return `${prefix}${formatRp(amount)}`;
}

function paginationWindow(current: number, total: number): number[] {
  if (total <= 5) return Array.from({ length: total }, (_, index) => index + 1);
  let start = Math.max(1, current - 2);
  const end = Math.min(total, start + 4);
  start = Math.max(1, end - 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function paginateList<T>(items: T[], requestedPage: number) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  return {
    currentPage,
    totalPages,
    pageItems: items.slice(startIndex, startIndex + PAGE_SIZE),
    resultStart: total === 0 ? 0 : startIndex + 1,
    resultEnd: Math.min(startIndex + PAGE_SIZE, total),
    total,
  };
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Response) {
    return `Server error (${err.status})`;
  }
  if (err && typeof err === 'object' && 'message' in err && typeof (err as Record<string, unknown>).message === 'string') {
    return (err as { message: string }).message;
  }
  if (typeof err === 'string') return err;
  return 'An unexpected error occurred.';
}

const inputCls = ADMIN_INPUT;

const labelCls = 'block text-sm font-medium text-[#2F140D] mb-1.5';

const PAGE_SIZE = 10;
const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';
const TH = 'py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap first:pl-5 last:pr-5';
const PAGER_BUTTON =
  'min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center rounded-[6px] border text-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ' +
  FOCUS_RING;

function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-16 px-4 text-center">
      <h3 className="font-medium text-[#2F140D]">{title}</h3>
      <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">{message}</p>
      {action}
    </div>
  );
}

function DialogHeader({
  title,
  description,
  onClose,
}: {
  title: string;
  description: string;
  onClose: () => void;
}) {
  return (
    <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E6DDD6] flex items-start justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <h2 className="font-semibold text-[#2F140D]">{title}</h2>
        <p className="text-sm text-[#5C4640]">{description}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close dialog"
        className={`w-11 h-11 -mr-2 flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] shrink-0 transition-colors ${FOCUS_RING}`}
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}

function PaginationFooter({
  label,
  singular,
  plural,
  resultStart,
  resultEnd,
  total,
  currentPage,
  totalPages,
  onPage,
}: {
  label: string;
  singular: string;
  plural: string;
  resultStart: number;
  resultEnd: number;
  total: number;
  currentPage: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (total === 0) return null;
  return (
    <div className="px-4 sm:px-5 py-4 border-t border-[#E6DDD6] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-[#5C4640] tabular-price">
        Showing {resultStart}-{resultEnd} of {total} {total === 1 ? singular : plural}
      </p>
      {totalPages > 1 && (
        <nav aria-label={label} className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPage(currentPage - 1)}
            disabled={currentPage === 1}
            className={`${PAGER_BUTTON} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
          >
            Previous
          </button>
          {paginationWindow(currentPage, totalPages).map((pageNumber) => (
            <button
              key={pageNumber}
              type="button"
              onClick={() => onPage(pageNumber)}
              aria-label={`Page ${pageNumber}`}
              aria-current={pageNumber === currentPage ? 'page' : undefined}
              className={`${PAGER_BUTTON} ${
                pageNumber === currentPage
                  ? 'bg-[#2F140D] border-[#2F140D] text-white font-medium'
                  : 'border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]'
              }`}
            >
              {pageNumber}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onPage(currentPage + 1)}
            disabled={currentPage === totalPages}
            className={`${PAGER_BUTTON} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}

/** Alert strip: 8px dot + plain text on the one soft surface, no tinted boxes, no left stripes. */
function AlertStrip({
  children,
  tone = 'error',
  actions,
}: {
  children: React.ReactNode;
  tone?: 'error' | 'success';
  actions?: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex flex-wrap items-center justify-between gap-3"
    >
      <p className="inline-flex items-start gap-2.5">
        <span
          className={`w-2 h-2 mt-[7px] rounded-full shrink-0 ${tone === 'error' ? 'bg-[#8A2B36]' : 'bg-[#356343]'}`}
          aria-hidden="true"
        />
        <span>{children}</span>
      </p>
      {actions}
    </div>
  );
}

export function AdminFinancePage() {
  const [range, setRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [data, setData] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<'OPERATING_EXPENSE' | 'DELIVERY_VARIANCE'>('OPERATING_EXPENSE');
  const [category, setCategory] = useState('Chiller & Utilities');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [expenseDialogError, setExpenseDialogError] = useState<string | null>(null);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('');
  const [ledgerDateFrom, setLedgerDateFrom] = useState('');
  const [ledgerDateTo, setLedgerDateTo] = useState('');
  const [ledgerQuery, setLedgerQuery] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);

  const requestSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    try {
      const res = await apiFetch<FinanceSummary>(`/api/admin/finance/summary?range=${range}`, { admin: true });
      if (seq !== requestSeqRef.current) return;
      setData(res);
      setLoadError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setLoadError(getErrorMessage(err));
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    setLedgerPage(1);
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    []
  );

  // Filter ledger entries
  const filteredEntries = useMemo(() => {
    if (!data) return [];
    const q = ledgerQuery.trim().toLowerCase();
    return data.entries.filter((e) => {
      if (ledgerTypeFilter && e.entryType !== ledgerTypeFilter) return false;
      if (ledgerDateFrom) {
        const entryDate = e.createdAt.split('T')[0];
        if (entryDate < ledgerDateFrom) return false;
      }
      if (ledgerDateTo) {
        const entryDate = e.createdAt.split('T')[0];
        if (entryDate > ledgerDateTo) return false;
      }
      if (q) {
        const haystack = `${cleanLedgerText(e.description)} ${e.category} ${e.referenceId ?? ''} ${formatEntryType(
          e.entryType
        )}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [data, ledgerTypeFilter, ledgerDateFrom, ledgerDateTo, ledgerQuery]);

  const clearFilters = () => {
    setLedgerTypeFilter('');
    setLedgerDateFrom('');
    setLedgerDateTo('');
    setLedgerQuery('');
    setLedgerPage(1);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null;
      setToast(null);
    }, 4500);
  };

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    setExpenseDialogError(null);
    const trimmedAmount = amount.trim();
    const amountIdr = Number(trimmedAmount);
    if (!category.trim()) {
      setExpenseDialogError('Category is required.');
      return;
    }
    if (!description.trim()) {
      setExpenseDialogError('Description is required.');
      return;
    }
    if (!Number.isInteger(amountIdr) || amountIdr < 500) {
      setExpenseDialogError('Amount must be a whole number of at least Rp 500.');
      return;
    }
    setSavingExpense(true);
    try {
      await apiFetch('/api/admin/finance/expenses', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          entryType,
          category: category.trim(),
          description: description.trim(),
          amountIdr,
        }),
      });
      setDescription('');
      setAmount('');
      setExpenseDialogOpen(false);
      setLedgerPage(1);
      showToast('Expense saved to the ledger.');
      await load();
    } catch (err) {
      setExpenseDialogError(getErrorMessage(err));
    } finally {
      setSavingExpense(false);
    }
  }

  const openExpenseDialog = () => {
    setExpenseDialogError(null);
    setExpenseDialogOpen(true);
  };

  const closeExpenseDialog = () => {
    if (savingExpense) return;
    setExpenseDialogOpen(false);
    setExpenseDialogError(null);
  };

  async function handleExportCsv() {
    setError(null);
    setExporting(true);
    try {
      const token = getAdminToken();
      const res = await fetch(getApiUrl(`/api/admin/finance/export.csv?range=${range}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        let msg = `Export failed (${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson.error) msg = errJson.error;
        } catch {}
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const rangeLabel = range === 'all' ? 'all-time' : range;
      a.download = `louis-aline-finance-${rangeLabel}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const handleRefresh = () => {
    setError(null);
    void load();
  };

  const compactPrimary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;
  const compactSecondary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;
  const quietLink = `text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:decoration-[#2F140D] transition-colors rounded-[6px] min-h-[44px] px-1 inline-flex items-center ${FOCUS_RING}`;

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="pb-6 border-b border-[#E6DDD6]">
          <h1 className="font-semibold text-[#2F140D]">Finance &amp; Profit</h1>
          <p className="text-sm text-[#5C4640] mt-1">
            Sales, costs, and profit for the selected period.
          </p>
        </div>
        {loadError ? (
          <div className="py-16 text-center space-y-4 max-w-xl mx-auto">
            <AlertStrip>{loadError}</AlertStrip>
            <button
              type="button"
              onClick={handleRefresh}
              className={`px-5 inline-flex items-center justify-center ${ADMIN_PRIMARY_BUTTON}`}
            >
              Try Again
            </button>
          </div>
        ) : (
          <div className="py-24 text-center">
            <p role="status" className="text-sm text-[#5C4640]">
              Loading finance records
            </p>
          </div>
        )}
      </div>
    );
  }

  const { pnl } = data;
  const parsedAmount = Number(amount);
  // Short axis labels on phones, where the 6-series chart is about 310px wide.
  const compactChart = typeof window !== 'undefined' && window.innerWidth < 640;
  const periodText =
    range === '7d' ? 'the last 7 days' : range === '30d' ? 'the last 30 days' : 'all time';

  const grossSales = pnl.salesRevenueIdr + pnl.deliveryRevenueIdr;
  const summaryCards = [
    { label: 'Gross Sales', value: grossSales, dot: 'bg-[#2F140D]', detail: `Products ${formatRp(pnl.salesRevenueIdr)}, delivery ${formatRp(pnl.deliveryRevenueIdr)}` },
    { label: 'Gross Profit', value: pnl.grossProfitIdr, dot: 'bg-[#356343]', detail: `Margin ${pnl.grossMarginPct}%` },
    { label: 'Net Profit', value: pnl.netProfitIdr, dot: pnl.netProfitIdr >= 0 ? 'bg-[#356343]' : 'bg-[#8A2B36]', detail: 'After spoilage, opex, and variance' },
    { label: 'Net Cashflow', value: pnl.netCashflowIdr, dot: pnl.netCashflowIdr >= 0 ? 'bg-[#356343]' : 'bg-[#8A2B36]', detail: pnl.netCashflowIdr >= 0 ? 'Cash in exceeds cash out' : 'Procurement is ahead of collected sales' },
  ];

  const baseChartData = [
    { name: 'Net Sales', short: 'Sales', value: Math.max(0, pnl.netSalesIdr), color: CHART.one },
    { name: 'COGS', short: 'COGS', value: Math.max(0, pnl.cogsSoldIdr), color: CHART.two },
    { name: 'Gross Profit', short: 'Gross', value: Math.max(0, pnl.grossProfitIdr), color: CHART.four },
    { name: 'Procurement', short: 'Stock', value: Math.max(0, pnl.procurementSpendIdr), color: CHART.three },
    { name: 'Opex', short: 'Opex', value: Math.max(0, pnl.operatingExpensesIdr), color: CHART.five },
    { name: 'Net Profit', short: 'Net', value: Math.max(0, pnl.netProfitIdr), color: CHART.one },
  ];

  const pnlRows: Array<{ label: string; value: number; sign: '+' | '-' | ''; bold?: boolean; note?: string }> = [
    { label: 'Product sales', value: pnl.salesRevenueIdr, sign: '+' },
    { label: 'Delivery fees', value: pnl.deliveryRevenueIdr, sign: '+' },
    { label: 'Refunds', value: pnl.refundsIdr, sign: '-' },
    { label: 'Net sales', value: pnl.netSalesIdr, sign: '', bold: true },
    { label: 'Cost of goods sold', value: pnl.cogsSoldIdr, sign: '-' },
    { label: 'Gross profit', value: pnl.grossProfitIdr, sign: '', bold: true, note: `${pnl.grossMarginPct}% margin` },
    { label: 'Spoilage loss', value: pnl.spoilageLossIdr, sign: '-' },
    { label: 'Operating expenses', value: pnl.operatingExpensesIdr, sign: '-' },
    { label: 'Delivery variance', value: pnl.deliveryVarianceIdr, sign: '-' },
    { label: 'Net profit', value: pnl.netProfitIdr, sign: '', bold: true },
    { label: 'Ingredient purchases', value: pnl.procurementSpendIdr, sign: '-' },
    { label: 'Net cashflow', value: pnl.netCashflowIdr, sign: '', bold: true },
  ];

  const typeOptions = [
    ...ENTRY_TYPE_OPTIONS,
    ...Array.from(new Set(data.entries.map((e) => e.entryType)))
      .filter((t) => !ENTRY_TYPE_OPTIONS.some((o) => o.value === t))
      .map((t) => ({ value: t, label: formatEntryType(t) })),
  ];

  const pagedEntries = paginateList(filteredEntries, ledgerPage);
  const hasLedgerFilter =
    ledgerTypeFilter !== '' || ledgerDateFrom !== '' || ledgerDateTo !== '' || ledgerQuery.trim() !== '';

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-[#E6DDD6]">
        <h1 className="font-semibold text-[#2F140D]">Finance &amp; Profit</h1>
        <p className="text-sm text-[#5C4640] mt-1">
          Sales, costs, and profit for {periodText}.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold text-[#2F140D]">All Finance</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-[8px] border border-[#E6DDD6] bg-white"
            role="group"
            aria-label="Date range"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                aria-pressed={range === opt.id}
                className={`min-h-[44px] px-4 text-sm font-medium rounded-[6px] transition-colors cursor-pointer ${FOCUS_RING} ${
                  range === opt.id
                    ? 'bg-[#2F140D] text-white'
                    : 'text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={handleRefresh} disabled={loading} className={compactSecondary}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            {loading ? 'Refreshing' : 'Refresh'}
          </button>
          <button type="button" onClick={() => void handleExportCsv()} disabled={exporting} className={compactSecondary}>
            <Download className="w-4 h-4" aria-hidden="true" />
            {exporting ? 'Exporting' : 'Export CSV'}
          </button>
        </div>
      </div>

      <section aria-label="Finance summary" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {summaryCards.map((card) => (
          <div key={card.label} className={`p-4 sm:p-5 min-w-0 ${PANEL}`}>
            <div className="flex items-center gap-2 text-[13px] sm:text-sm text-[#5C4640]">
              <span className={`w-2 h-2 rounded-full shrink-0 ${card.dot}`} aria-hidden="true" />
              <span>{card.label}</span>
            </div>
            <div className="mt-3 text-xl sm:text-3xl font-semibold leading-none text-[#2F140D] tabular-price whitespace-nowrap">
              {card.value < 0 ? `-${formatRp(Math.abs(card.value))}` : formatRp(card.value)}
            </div>
            <p className="mt-2 text-xs text-[#5C4640]">{card.detail}</p>
          </div>
        ))}
      </section>

      {loadError && (
        <AlertStrip
          actions={
            <button type="button" onClick={handleRefresh} className={quietLink}>
              Try Again
            </button>
          }
        >
          {loadError}
          <span className="text-[#5C4640]"> Showing the last loaded finance summary.</span>
        </AlertStrip>
      )}
      {error && <AlertStrip>{error}</AlertStrip>}
      {toast && <AlertStrip tone="success">{toast}</AlertStrip>}

      <section
        aria-labelledby="fin-chart-heading"
        className={`${PANEL} p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10`}
      >
        <div className="lg:col-span-7 min-w-0 flex flex-col">
          <h2 id="fin-chart-heading" className="font-semibold text-[#2F140D]">
            Are box sales covering ingredients and costs?
          </h2>
          <p className="text-sm text-[#5C4640] mt-1 tabular-price">
            Net cashflow for {periodText}:{' '}
            {pnl.netCashflowIdr < 0
              ? `-${formatRp(Math.abs(pnl.netCashflowIdr))}`
              : formatRp(pnl.netCashflowIdr)}
          </p>
          <div className="h-72 sm:h-80 lg:h-auto lg:flex-1 lg:min-h-[420px] mt-3 mb-6 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={baseChartData} margin={{ top: 16, right: 8, left: 0, bottom: 4 }} barCategoryGap="18%">
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD6" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={AXIS_TICK_STYLE}
                  axisLine={{ stroke: '#E6DDD6' }}
                  tickLine={false}
                  tickMargin={10}
                  tickFormatter={(v: string, index: number) => (compactChart ? baseChartData[index]?.short ?? v : v)}
                />
                <YAxis
                  tick={AXIS_TICK_STYLE}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tickMargin={8}
                  tickCount={5}
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip content={<AdminChartTooltip valueFormatter={(val) => formatRp(Number(val))} />} />
                <Bar dataKey="value" name="Amount" radius={[3, 3, 0, 0]} stroke="#FFFFFF" strokeWidth={2}>
                  {baseChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0">
          <h2 className="font-semibold text-[#2F140D]">Profit and loss statement</h2>
          <p className="text-sm text-[#5C4640] mt-1">
            Every line behind the cards, for {periodText}.
          </p>
          <dl className="mt-3 divide-y divide-[#E6DDD6] text-sm">
            {pnlRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className={row.bold ? 'font-medium text-[#2F140D]' : 'text-[#5C4640]'}>
                  {row.label}
                  {row.note && <span className="ml-2 text-xs text-[#5C4640]">{row.note}</span>}
                </dt>
                <dd
                  className={`tabular-price whitespace-nowrap ${
                    row.bold ? 'font-semibold text-[#2F140D]' : 'text-[#2F140D]'
                  }`}
                >
                  {row.sign === '+' ? '+' : row.sign === '-' ? '-' : ''}
                  {formatRp(Math.abs(row.value))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="fin-ledger-heading" className={`${PANEL} overflow-hidden`}>
        <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="fin-ledger-heading" className="text-xl font-semibold text-[#2F140D]">
              Recent Ledger Entries
            </h2>
            <p className="text-sm text-[#5C4640] mt-0.5">
              Every sale, cost, and expense recorded in {periodText}.
            </p>
          </div>
          <button type="button" onClick={openExpenseDialog} className={compactPrimary}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Record Expense
          </button>
        </div>

        <div className="px-4 sm:px-5 pb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="w-full sm:max-w-xs">
            <label htmlFor="ledger-search" className="block text-sm font-medium text-[#2F140D] mb-1.5">
              Search Ledger
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="ledger-search"
                value={ledgerQuery}
                onChange={(e) => {
                  setLedgerQuery(e.target.value);
                  setLedgerPage(1);
                }}
                placeholder="Description, category, or reference"
                className={`${ADMIN_INPUT} pl-9 pr-3.5`}
              />
            </div>
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="filter-type" className={labelCls}>
              Type
            </label>
            <AdminSelect
              id="filter-type"
              value={ledgerTypeFilter}
              onValueChange={(v) => {
                setLedgerTypeFilter(v);
                setLedgerPage(1);
              }}
              options={typeOptions}
            />
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="filter-from" className={labelCls}>
              Date From
            </label>
            <DatePicker
              id="filter-from"
              value={ledgerDateFrom}
              to={ledgerDateTo || undefined}
              onChange={(v) => {
                setLedgerDateFrom(v);
                setLedgerPage(1);
              }}
              placeholder="Any date"
            />
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="filter-to" className={labelCls}>
              Date To
            </label>
            <DatePicker
              id="filter-to"
              value={ledgerDateTo}
              from={ledgerDateFrom || undefined}
              onChange={(v) => {
                setLedgerDateTo(v);
                setLedgerPage(1);
              }}
              placeholder="Any date"
            />
          </div>
        </div>

        <div id="ledger-panel" role="region" aria-label="Ledger entries">
          {data.entries.length === 0 ? (
            <EmptyState
              title="No ledger entries yet"
              message="Sales, purchases, and expenses show up here as soon as they are recorded."
              action={
                <button
                  type="button"
                  onClick={openExpenseDialog}
                  className={`mt-5 px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
                >
                  Record Expense
                </button>
              }
            />
          ) : filteredEntries.length === 0 ? (
            <EmptyState
              title="No ledger entries match"
              message="Adjust the search, type, or dates to see more entries."
              action={
                hasLedgerFilter ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className={`mt-5 px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
                  >
                    Clear search and filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden xl:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <caption className="sr-only">Ledger entries newest first</caption>
                  <thead>
                    <tr className="border-b border-[#E6DDD6]">
                      <th scope="col" className={TH}>Date</th>
                      <th scope="col" className={TH}>Type</th>
                      <th scope="col" className={TH}>Description</th>
                      <th scope="col" className={`${TH} text-right`}>Amount</th>
                      <th scope="col" className={`${TH} text-right`}>Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD6]">
                    {pagedEntries.pageItems.map((e) => (
                      <tr key={e.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                        <td className="py-3.5 pl-5 pr-3 align-middle tabular-price text-[#5C4640] whitespace-nowrap">
                          {formatShortDate(e.createdAt)}
                        </td>
                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 text-[#2F140D]">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${directionDot(e.direction)}`}
                              aria-hidden="true"
                            />
                            <span>{formatEntryType(e.entryType)}</span>
                          </span>
                        </td>
                        <th scope="row" className="py-3.5 px-3 align-middle font-normal max-w-[380px]">
                          <div className="font-medium text-[#2F140D]">{cleanLedgerText(e.description)}</div>
                          <div className="text-xs text-[#5C4640] mt-0.5">{cleanLedgerText(e.category)}</div>
                        </th>
                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-price font-medium text-[#2F140D]">
                          {formatSigned(e.direction, e.amountIdr)}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 align-middle text-right whitespace-nowrap text-[#5C4640] tabular-price">
                          {e.referenceId || 'Manual'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                {pagedEntries.pageItems.map((e) => (
                  <li key={e.id} className="p-4 sm:p-5 hover:bg-[#F5EFEA]/50 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#2F140D]">{cleanLedgerText(e.description)}</p>
                        <p className="text-xs text-[#5C4640] mt-0.5">{cleanLedgerText(e.category)}</p>
                      </div>
                      <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                        {formatSigned(e.direction, e.amountIdr)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C4640]">
                      <span className="inline-flex items-center gap-2 font-medium text-[#2F140D]">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${directionDot(e.direction)}`} aria-hidden="true" />
                        {formatEntryType(e.entryType)}
                      </span>
                      <span className="tabular-price">{formatShortDate(e.createdAt)}</span>
                      {e.referenceId && <span className="tabular-price">{e.referenceId}</span>}
                    </div>
                  </li>
                ))}
              </ul>

              <PaginationFooter
                label="Ledger pagination"
                singular="entry"
                plural="entries"
                resultStart={pagedEntries.resultStart}
                resultEnd={pagedEntries.resultEnd}
                total={pagedEntries.total}
                currentPage={pagedEntries.currentPage}
                totalPages={pagedEntries.totalPages}
                onPage={setLedgerPage}
              />
            </>
          )}
        </div>
      </section>

      <Dialog
        open={expenseDialogOpen}
        onClose={closeExpenseDialog}
        label="Record Operating Expense"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddExpense} noValidate>
          <DialogHeader
            title="Record Operating Expense"
            description="Add a real expense or delivery variance to the ledger."
            onClose={closeExpenseDialog}
          />
          <div className="px-5 sm:px-6 py-5 space-y-4">
            {expenseDialogError && <AlertStrip>{expenseDialogError}</AlertStrip>}
            <div>
              <label htmlFor="exp-type" className={labelCls}>Entry Type</label>
              <AdminSelect
                id="exp-type"
                value={entryType}
                onValueChange={(v) => setEntryType(v as 'OPERATING_EXPENSE' | 'DELIVERY_VARIANCE')}
                disabled={savingExpense}
                options={[
                  { value: 'OPERATING_EXPENSE', label: 'Operating Expense' },
                  { value: 'DELIVERY_VARIANCE', label: 'GoSend Delivery Variance' },
                ]}
              />
            </div>
            <div>
              <label htmlFor="exp-category" className={labelCls}>Category</label>
              <input
                id="exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={savingExpense}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="exp-desc" className={labelCls}>Description</label>
              <input
                id="exp-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={savingExpense}
                placeholder="For example: December electricity bill"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="exp-amount" className={labelCls}>Amount (IDR)</label>
              <input
                id="exp-amount"
                type="number"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={savingExpense}
                className={`${inputCls} tabular-price font-medium`}
              />
              {amount.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0 && (
                <p className="mt-1.5 text-sm text-[#5C4640] tabular-price">{formatRp(parsedAmount)}</p>
              )}
            </div>
          </div>
          <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button type="button" onClick={closeExpenseDialog} disabled={savingExpense} className={compactSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={savingExpense} className={compactPrimary}>
              {savingExpense ? 'Saving' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

