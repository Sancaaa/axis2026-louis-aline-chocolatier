import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cleanLedgerText, formatRp, formatShortDate } from '../../lib/format';
import type { ExpiryKind, ExpiryReport, ExpiryReportRow, ExpiryWriteOffResult } from '../../types';
import { Dialog } from '../../components/ui/overlay';
import { AdminSelect } from '../../components/ui/select';
import { DatePicker } from '../../components/ui/date-picker';
import {
  ADMIN_INPUT,
  ADMIN_PRIMARY_BUTTON,
  ADMIN_SECONDARY_BUTTON,
  FOCUS_RING,
  UnderlineTabs,
} from '../../components/ui/admin';

const HORIZONS = [3, 7, 14] as const;
const DEFAULT_HORIZON = 7;
const PAGE_SIZE = 10;
const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';
const LABEL = 'block text-sm font-medium text-[#2F140D] mb-1.5';

type ExpiryFilter = 'all' | 'write_off' | 'leftover' | 'covered' | 'raw' | 'finished';
type ExpiryUrgency = 'expired' | 'today' | 'soon' | 'later';

interface ExpiryBadge {
  key: ExpiryUrgency;
  label: string;
  dot: string;
}

const EXPIRY_FILTERS: Array<{ value: ExpiryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'write_off', label: 'Write off' },
  { value: 'leftover', label: 'Leftover' },
  { value: 'covered', label: 'Covered' },
  { value: 'raw', label: 'Raw materials' },
  { value: 'finished', label: 'Finished goods' },
];

const EXPIRY_STATUS_OPTIONS = [
  { value: 'all' as const, label: 'All statuses' },
  { value: 'expired' as const, label: 'Expired' },
  { value: 'today' as const, label: 'Expires today' },
  { value: 'soon' as const, label: 'Expiring soon' },
  { value: 'later' as const, label: 'Later' },
];

/** Calendar days between two YYYY-MM-DD dates (b - a). UTC math avoids DST drift. */
function daysBetween(a: string, b: string): number | null {
  const ma = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a);
  const mb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
  if (!ma || !mb) return null;
  const ta = Date.UTC(Number(ma[1]), Number(ma[2]) - 1, Number(ma[3]));
  const tb = Date.UTC(Number(mb[1]), Number(mb[2]) - 1, Number(mb[3]));
  return Math.round((tb - ta) / 86_400_000);
}

function formatShortDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const date = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : new Date(iso);
  return date.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Formats a YYYY-MM-DD date as "Fri, 25 Dec 2026" without timezone shift. */
function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) return 'None';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return formatShortDate(iso);
  return formatShortDay(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
}

function formatNum(n: number, digits = 0): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatQty(qty: number, unit: string, digits = 0): string {
  const num = formatNum(Math.round(qty * 10) / 10, digits);
  return unit === 'pcs' ? `${num} pcs` : `${num} ${unit}`;
}

function kindLabel(kind: ExpiryKind): string {
  return kind === 'raw' ? 'Raw material' : 'Finished';
}

function daysLeft(row: ExpiryReportRow, asOf: string): number | null {
  if (!row.expiryDate) return null;
  return daysBetween(asOf, row.expiryDate);
}

function expiresInText(row: ExpiryReportRow, asOf: string): string {
  if (!row.expiryDate) return 'No expiry';
  const days = daysLeft(row, asOf);
  if (days === null) return formatIsoDate(row.expiryDate);
  if (days < 0) {
    const ago = Math.abs(days);
    return ago === 1 ? 'Expired 1 day ago' : `Expired ${ago} days ago`;
  }
  if (days === 0) return 'Today';
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

function expiryBadge(row: ExpiryReportRow, asOf: string, horizon: number): ExpiryBadge {
  const days = daysLeft(row, asOf);
  if (row.status === 'expired' || (days !== null && days < 0)) {
    return { key: 'expired', label: 'Expired', dot: 'bg-[#8A2B36]' };
  }
  if (days === 0) {
    return { key: 'today', label: 'Expires today', dot: 'bg-[#8E5E1E]' };
  }
  if (days !== null && days <= horizon) {
    return { key: 'soon', label: 'Expiring soon', dot: 'bg-[#8E5E1E]' };
  }
  return { key: 'later', label: 'Later', dot: 'bg-[#356335]' };
}

function isLeftover(row: ExpiryReportRow): boolean {
  return row.projectedLeftover > 0 && row.status !== 'expired';
}

function matchesExpiryFilter(row: ExpiryReportRow, filter: ExpiryFilter): boolean {
  switch (filter) {
    case 'write_off':
      return row.status === 'expired' || row.recommendation.startsWith('Write off');
    case 'leftover':
      return isLeftover(row);
    case 'covered':
      return !isLeftover(row) && row.status !== 'expired' && !row.recommendation.startsWith('Write off');
    case 'raw':
      return row.kind === 'raw';
    case 'finished':
      return row.kind === 'sku';
    default:
      return true;
  }
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? cleanLedgerText(err.message) : fallback;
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
          className={`w-2 h-2 mt-[7px] rounded-full shrink-0 ${
            tone === 'error' ? 'bg-[#8A2B36]' : 'bg-[#356343]'
          }`}
          aria-hidden="true"
        />
        <span>{children}</span>
      </p>
      {actions}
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
        <h2 className="font-semibold text-[#2F140D]" id="expiry-dialog-title">
          {title}
        </h2>
        <p className="text-sm text-[#5C4640]">{description}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={`Close ${title.toLowerCase()}`}
        className={`w-11 h-11 -mr-2 flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] shrink-0 transition-colors ${FOCUS_RING}`}
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}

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
      <h2 className="text-[#2F140D]">{title}</h2>
      <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">{message}</p>
      {action}
    </div>
  );
}

export function AdminExpiryPage() {
  const [horizon, setHorizon] = useState<number>(DEFAULT_HORIZON);
  const [report, setReport] = useState<ExpiryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [filter, setFilter] = useState<ExpiryFilter>('all');
  const [urgency, setUrgency] = useState<'all' | ExpiryUrgency>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [dateEditRow, setDateEditRow] = useState<ExpiryReportRow | null>(null);
  const [dateEditValue, setDateEditValue] = useState('');
  const [dateEditError, setDateEditError] = useState<string | null>(null);
  const [shelfEditRow, setShelfEditRow] = useState<ExpiryReportRow | null>(null);
  const [shelfEditValue, setShelfEditValue] = useState('');
  const [shelfEditError, setShelfEditError] = useState<string | null>(null);

  const [writeOffRow, setWriteOffRow] = useState<ExpiryReportRow | null>(null);
  const [writeOffQty, setWriteOffQty] = useState('');
  const [writeOffNote, setWriteOffNote] = useState('');
  const [writeOffError, setWriteOffError] = useState<string | null>(null);
  const [writingOff, setWritingOff] = useState(false);

  const requestSeqRef = useRef(0);
  const bannerTimerRef = useRef<number | null>(null);

  const clearBannerTimer = () => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
  };

  const loadReport = useCallback(async (h: number) => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    try {
      const data = await apiFetch<ExpiryReport>(`/api/admin/expiry?horizon=${h}`, { admin: true });
      if (seq !== requestSeqRef.current) return;
      setReport(data);
      setLoadError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setLoadError(getErrorMessage(err, 'Unable to load the expiry report.'));
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(horizon);
  }, [horizon, loadReport]);

  useEffect(() => clearBannerTimer, []);

  const notify = (msg: string) => {
    setError(null);
    setBanner(msg);
    clearBannerTimer();
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setBanner((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  function changeHorizon(h: number) {
    if (h === horizon) return;
    setError(null);
    setPage(1);
    setHorizon(h);
  }

  function handleRefresh() {
    setError(null);
    void loadReport(horizon);
  }

  function clearFilters() {
    setFilter('all');
    setUrgency('all');
    setQuery('');
    setPage(1);
  }

  function openDateEdit(row: ExpiryReportRow) {
    setDateEditError(null);
    setDateEditRow(row);
    setDateEditValue(row.expiryDate ?? '');
  }

  function closeDateEdit() {
    if (savingKey !== null) return;
    setDateEditRow(null);
    setDateEditError(null);
  }

  function openShelfEdit(row: ExpiryReportRow) {
    setShelfEditError(null);
    setShelfEditRow(row);
    setShelfEditValue(row.shelfLifeDays != null ? String(row.shelfLifeDays) : '');
  }

  function closeShelfEdit() {
    if (savingKey !== null) return;
    setShelfEditRow(null);
    setShelfEditError(null);
  }

  async function saveLotDate(row: ExpiryReportRow, value: string) {
    const trimmed = value.trim();
    if (trimmed !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      setDateEditError('Expiry date must be a valid date, or empty to clear it.');
      return;
    }
    const next = trimmed === '' ? null : trimmed;
    if (next === (row.expiryDate ?? null)) {
      setDateEditRow(null);
      return;
    }
    setDateEditError(null);
    setError(null);
    setBanner(null);
    setSavingKey('date');
    try {
      await apiFetch(`/api/admin/expiry/lot/${row.kind}/${encodeURIComponent(row.lotId)}`, {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ expiryDate: next }),
      });
      setDateEditRow(null);
      notify(
        next
          ? `Expiry date for ${cleanLedgerText(row.name)} set to ${formatIsoDate(next)}.`
          : `Expiry date for ${cleanLedgerText(row.name)} cleared.`
      );
      await loadReport(horizon);
    } catch (err) {
      setDateEditError(getErrorMessage(err, 'Unable to save the expiry date. Please try again.'));
    } finally {
      setSavingKey(null);
    }
  }

  async function saveShelfLife(row: ExpiryReportRow, value: string) {
    const trimmed = value.trim();
    let days: number | null = null;
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
        setShelfEditError('Shelf life must be a whole number of days between 1 and 3650, or empty to clear it.');
        return;
      }
      days = parsed;
    }
    if (days === (row.shelfLifeDays ?? null)) {
      setShelfEditRow(null);
      return;
    }
    setShelfEditError(null);
    setError(null);
    setBanner(null);
    setSavingKey('shelf');
    try {
      await apiFetch('/api/admin/expiry/shelf-life', {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ kind: row.kind, id: row.itemId, days }),
      });
      setShelfEditRow(null);
      notify(
        days == null
          ? `Shelf life cleared for ${cleanLedgerText(row.name)}. Existing lots keep their dates.`
          : `Shelf life for ${cleanLedgerText(row.name)} set to ${days} ${days === 1 ? 'day' : 'days'}. Existing lots keep their dates.`
      );
      await loadReport(horizon);
    } catch (err) {
      setShelfEditError(getErrorMessage(err, 'Unable to save the shelf life. Please try again.'));
    } finally {
      setSavingKey(null);
    }
  }

  function openWriteOff(row: ExpiryReportRow) {
    setWriteOffRow(row);
    setWriteOffQty(String(row.remainingQty));
    setWriteOffNote('');
    setWriteOffError(null);
  }

  const closeWriteOff = useCallback(() => {
    if (writingOff) return;
    setWriteOffRow(null);
    setWriteOffError(null);
  }, [writingOff]);

  async function submitWriteOff(e: React.FormEvent) {
    e.preventDefault();
    const row = writeOffRow;
    if (!row) return;
    const trimmed = writeOffQty.trim();
    const qty = trimmed === '' ? row.remainingQty : Number(trimmed);
    if (!Number.isInteger(qty) || qty <= 0) {
      setWriteOffError('Write-off quantity must be a whole number of 1 or more.');
      return;
    }
    if (qty > row.remainingQty) {
      setWriteOffError(
        `Write-off quantity cannot be more than the ${formatQty(row.remainingQty, row.unit)} remaining.`
      );
      return;
    }
    setWriteOffError(null);
    setWritingOff(true);
    try {
      const note = writeOffNote.trim();
      const res = await apiFetch<ExpiryWriteOffResult>('/api/admin/expiry/write-off', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          kind: row.kind,
          lotId: row.lotId,
          qty,
          ...(note ? { note } : {}),
        }),
      });
      const scope = res.remainingQty > 0 ? 'this lot' : 'the lot';
      notify(
        `Wrote off ${formatQty(res.wroteOffQty, row.unit)} of ${cleanLedgerText(row.name)}. Loss ${formatRp(res.lossIdr)}, ${formatQty(res.remainingQty, row.unit)} left in ${scope}.`
      );
      setWriteOffRow(null);
      await loadReport(horizon);
    } catch (err) {
      setWriteOffError(getErrorMessage(err, 'Unable to write off this lot. Please try again.'));
    } finally {
      setWritingOff(false);
    }
  }

  if (!report) {
    return (
      <div className="py-24 text-center">
        {loadError ? (
          <div className="space-y-4 max-w-xl mx-auto">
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
          <p role="status" className="text-sm text-[#5C4640]">
            Loading expiry report
          </p>
        )}
      </div>
    );
  }

  const asOf = report.asOf;
  const q = query.trim().toLowerCase();
  const trimmedQuery = query.trim();
  const writeOffParsed = Number(writeOffQty.trim());
  const writeOffQtyDisplay =
    writeOffQty.trim() !== '' && Number.isFinite(writeOffParsed) && writeOffParsed > 0
      ? formatQty(writeOffParsed, writeOffRow?.unit ?? '')
      : writeOffRow
        ? formatQty(writeOffRow.remainingQty, writeOffRow.unit)
        : '';

  const stats = report.lots.reduce(
    (acc, row) => {
      const days = daysLeft(row, asOf);
      if (row.status === 'expired' || (days !== null && days < 0)) acc.expired += 1;
      else if (days === 0) acc.today += 1;
      else if (days !== null && days <= horizon) acc.expiring += 1;
      if (isLeftover(row)) acc.leftover += 1;
      return acc;
    },
    { expired: 0, today: 0, expiring: 0, leftover: 0 }
  );

  const filterCount = (id: ExpiryFilter) =>
    report.lots.filter((row) => matchesExpiryFilter(row, id)).length;

  const tabOptions = EXPIRY_FILTERS.map((item) => ({
    value: item.value,
    label: (
      <span className="inline-flex items-baseline gap-1.5">
        {item.label}
        <span className="text-xs font-normal tabular-price opacity-80">{filterCount(item.value)}</span>
      </span>
    ),
  }));

  const filteredLots = report.lots.filter((row) => {
    if (!matchesExpiryFilter(row, filter)) return false;
    if (urgency !== 'all' && expiryBadge(row, asOf, horizon).key !== urgency) return false;
    if (!q) return true;
    const haystack =
      `${cleanLedgerText(row.name)} ${row.lotId} ${kindLabel(row.kind)} ${expiresInText(row, asOf)} ${cleanLedgerText(row.recommendation)}`.toLowerCase();
    return haystack.includes(q);
  });

  const paged = paginateList(filteredLots, page);
  const pageNumbers = paginationWindow(paged.currentPage, paged.totalPages);
  const hasActiveFilter = q !== '' || filter !== 'all' || urgency !== 'all';
  const summaryCards = [
    { label: 'Open Lots', value: report.lots.length, dot: 'bg-[#2F140D]' },
    { label: 'Expired', value: stats.expired, dot: 'bg-[#8A2B36]' },
    { label: 'Expiring Soon', value: stats.expiring + stats.today, dot: 'bg-[#8E5E1E]' },
    { label: 'Leftover Expected', value: stats.leftover, dot: 'bg-[#356343]' },
  ];

  const quietLink = `text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:decoration-[#2F140D] transition-colors rounded-[6px] min-h-[44px] px-1 inline-flex items-center ${FOCUS_RING}`;
  const compactSecondary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;
  const compactPrimary = `px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;

  // Page actions stay above the summary cards; row icons are the inline edit and write-off controls.

  const quietIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] transition-colors shrink-0 cursor-pointer ${FOCUS_RING}`;
  const primaryIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] bg-[#2F140D] hover:bg-[#421E14] text-white transition-colors shrink-0 cursor-pointer ${FOCUS_RING}`;

  const renderRowActions = (row: ExpiryReportRow, isExpired: boolean) => (
    <>
      <button
        type="button"
        onClick={() => openDateEdit(row)}
        aria-label={`Edit expiry date for ${cleanLedgerText(row.name)}`}
        title="Edit date"
        className={quietIconButton}
      >
        <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>
      {isExpired && (
        <button
          type="button"
          onClick={() => openWriteOff(row)}
          aria-label={`Write off ${cleanLedgerText(row.name)}`}
          title="Write off"
          className={primaryIconButton}
        >
          <Minus className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-[#E6DDD6]">
        <h1 className="font-semibold text-[#2F140D]">Expiry</h1>
        <p className="text-sm text-[#5C4640] mt-1">
          What expires next, what will be left over, and what to do with it.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold text-[#2F140D]" id="expiry-list-heading">
          Expiry Lots
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-[8px] border border-[#E6DDD6] bg-white" role="group" aria-label="Expiry forecast horizon">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => changeHorizon(h)}
                aria-pressed={horizon === h}
                className={`min-h-[44px] px-4 text-sm font-medium rounded-[6px] transition-colors cursor-pointer ${FOCUS_RING} ${
                  horizon === h
                    ? 'bg-[#2F140D] text-white'
                    : 'text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA]'
                }`}
              >
                {h} days
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className={compactSecondary}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            {loading ? 'Refreshing' : 'Refresh'}
          </button>
        </div>
      </div>

      <section aria-label="Expiry summary" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {summaryCards.map((card) => (
          <div key={card.label} className={`p-4 sm:p-5 ${PANEL}`}>
            <div className="flex items-center gap-2 text-[13px] sm:text-sm text-[#5C4640]">
              <span className={`w-2 h-2 rounded-full shrink-0 ${card.dot}`} aria-hidden="true" />
              <span>{card.label}</span>
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-semibold leading-none text-[#2F140D] tabular-price">
              {card.value}
            </div>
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
          {report.lots.length > 0 && (
            <span className="text-[#5C4640]"> Showing the last loaded expiry report.</span>
          )}
        </AlertStrip>
      )}
      {error && <AlertStrip>{error}</AlertStrip>}
      {banner && <AlertStrip tone="success">{banner}</AlertStrip>}

      <section aria-labelledby="expiry-list-heading" className={`${PANEL} overflow-hidden`}>
        <div className="px-4 sm:px-5 pt-2">
          <UnderlineTabs
            label="Expiry lots"
            value={filter}
            panelId="expiry-panel"
            onChange={(next) => {
              setFilter(next);
              setPage(1);
            }}
            options={tabOptions}
          />
        </div>

        <div id="expiry-panel" role="tabpanel" aria-label="Expiry lots">
          <div className="px-4 sm:px-5 pt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <label htmlFor="expiry-search" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                Search Expiry
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="expiry-search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Item, lot ID, or recommendation"
                  className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                />
              </div>
            </div>

            <div className="w-full sm:w-52">
              <label htmlFor="expiry-status-filter" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                Expiry status
              </label>
              <AdminSelect
                id="expiry-status-filter"
                value={urgency}
                onValueChange={(v) => {
                  setUrgency(v as 'all' | ExpiryUrgency);
                  setPage(1);
                }}
                options={EXPIRY_STATUS_OPTIONS}
              />
            </div>
          </div>

          <div className="px-4 sm:px-5 pt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#5C4640]">
            <span className="tabular-price">As of {formatIsoDate(asOf)}</span>
            <span>{horizon} day horizon, {stats.today + stats.expiring} {stats.today + stats.expiring === 1 ? 'lot' : 'lots'} due</span>
          </div>

          {report.lots.length === 0 ? (
            <EmptyState
              title="No lots with stock left"
              message="Purchases and production batches will show up here once they carry an expiry date."
            />
          ) : filteredLots.length === 0 ? (
            <EmptyState
              title="No expiry lots match"
              message={
                q
                  ? `No lots match "${trimmedQuery}". Adjust the search or filters to see more lots.`
                  : 'No lots in this queue. Choose another filter or clear the status filter.'
              }
              action={
                hasActiveFilter ? (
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
                  <caption className="sr-only">Expiry lots sorted by soonest expiry</caption>
                  <thead>
                    <tr className="border-b border-[#E6DDD6]">
                      <th scope="col" className="py-3.5 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Lot
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Expires
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Status
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                        Remaining
                      </th>
                      <th scope="col" className="py-3.5 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD6]">
                    {paged.pageItems.map((row) => {
                      const badge = expiryBadge(row, asOf, horizon);
                      const isExpired = row.status === 'expired';
                      return (
                        <tr key={`${row.kind}:${row.lotId}`} className="hover:bg-[#F5EFEA]/50 transition-colors">
                          <th scope="row" className="py-3.5 pl-5 pr-3 align-middle font-normal max-w-[340px]">
                            <div className="font-medium text-[#2F140D]">{cleanLedgerText(row.name)}</div>
                            <div className="text-xs text-[#5C4640] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span className="tabular-price break-words">{row.lotId}, {kindLabel(row.kind)}</span>
                              {' '}
                              <button
                                type="button"
                                onClick={() => openShelfEdit(row)}
                                aria-label={`Edit shelf life for ${cleanLedgerText(row.name)}`}
                                className={`text-xs text-[#5C4640] underline decoration-[#C9B7AC] underline-offset-2 hover:text-[#2F140D] hover:decoration-[#2F140D] rounded-[6px] min-h-[44px] px-0.5 inline-flex items-center ${FOCUS_RING}`}
                              >
                                {row.shelfLifeDays != null ? `Shelf life ${row.shelfLifeDays}d` : 'Set shelf life'}
                              </button>
                            </div>
                          </th>
                          <td className="py-3.5 px-3 align-middle">
                            <div className="tabular-price text-[#2F140D] whitespace-nowrap">
                              {formatIsoDate(row.expiryDate)}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price whitespace-nowrap">
                              {expiresInText(row, asOf)}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-middle">
                            <span className="inline-flex items-center gap-2 text-[#2F140D] whitespace-nowrap">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${badge.dot}`}
                                aria-hidden="true"
                              />
                              <span>{badge.label}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            <div className="font-medium text-[#2F140D] tabular-price">
                              {formatQty(row.remainingQty, row.unit)}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5 max-w-[220px] ml-auto">
                              {isExpired
                                ? 'Past expiry, write off or extend the date'
                                : isLeftover(row)
                                  ? `Leftover ${formatQty(row.projectedLeftover, row.unit)} by ${horizon} ${horizon === 1 ? 'day' : 'days'}`
                                  : 'Covered by usage pace'}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price">
                              Pace {formatQty(row.usagePace, row.unit, 1)} / day
                            </div>
                          </td>
                          <td className="py-2 pl-3 pr-5 align-middle text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {renderRowActions(row, isExpired)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                {paged.pageItems.map((row) => {
                  const badge = expiryBadge(row, asOf, horizon);
                  const isExpired = row.status === 'expired';
                  return (
                    <li key={`${row.kind}:${row.lotId}`} className="p-4 sm:p-5 hover:bg-[#F5EFEA]/50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#2F140D]">{cleanLedgerText(row.name)}</p>
                          <p className="text-xs text-[#5C4640] mt-0.5 tabular-price break-words">{row.lotId}, {kindLabel(row.kind)}</p>
                          <div className="mt-0.5">
                            <button
                              type="button"
                              onClick={() => openShelfEdit(row)}
                              aria-label={`Edit shelf life for ${cleanLedgerText(row.name)}`}
                              className={`text-xs text-[#5C4640] underline decoration-[#C9B7AC] underline-offset-2 hover:text-[#2F140D] hover:decoration-[#2F140D] rounded-[6px] min-h-[44px] px-0.5 inline-flex items-center ${FOCUS_RING}`}
                            >
                              {row.shelfLifeDays != null ? `Shelf life ${row.shelfLifeDays}d` : 'Set shelf life'}
                            </button>
                          </div>
                        </div>
                        <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                          {formatQty(row.remainingQty, row.unit)}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5C4640]">
                        <span className="inline-flex items-center gap-2 font-medium text-[#2F140D]">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${badge.dot}`} aria-hidden="true" />
                          {badge.label}
                        </span>
                        <span className="tabular-price text-[#2F140D]">
                          Expires {formatIsoDate(row.expiryDate)}
                        </span>
                        <span className="tabular-price">{expiresInText(row, asOf)}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#5C4640]">
                        {isLeftover(row)
                          ? `Leftover ${formatQty(row.projectedLeftover, row.unit)} by ${horizon} ${horizon === 1 ? 'day' : 'days'}, pace ${formatQty(row.usagePace, row.unit, 1)} / day`
                          : isExpired
                            ? `Past expiry, pace ${formatQty(row.usagePace, row.unit, 1)} / day`
                            : `Covered by usage pace, ${formatQty(row.usagePace, row.unit, 1)} / day`}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {renderRowActions(row, isExpired)}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="px-4 sm:px-5 py-4 border-t border-[#E6DDD6] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[#5C4640] tabular-price">
                  Showing {paged.resultStart}-{paged.resultEnd} of {filteredLots.length}{' '}
                  {filteredLots.length === 1 ? 'lot' : 'lots'}
                </p>
                {paged.totalPages > 1 && (
                  <nav aria-label="Expiry lots pagination" className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPage(paged.currentPage - 1)}
                      disabled={paged.currentPage === 1}
                      className={`${PAGER_BUTTON} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
                    >
                      Previous
                    </button>
                    {pageNumbers.map((pageNumber) => (
                      <button
                        key={pageNumber}
                        type="button"
                        onClick={() => setPage(pageNumber)}
                        aria-label={`Page ${pageNumber}`}
                        aria-current={pageNumber === paged.currentPage ? 'page' : undefined}
                        className={`${PAGER_BUTTON} ${
                          pageNumber === paged.currentPage
                            ? 'bg-[#2F140D] border-[#2F140D] text-white font-medium'
                            : 'border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]'
                        }`}
                      >
                        {pageNumber}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPage(paged.currentPage + 1)}
                      disabled={paged.currentPage === paged.totalPages}
                      className={`${PAGER_BUTTON} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
                    >
                      Next
                    </button>
                  </nav>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      <Dialog
        open={Boolean(dateEditRow)}
        onClose={closeDateEdit}
        label="Edit expiry date"
        maxWidthClass="max-w-md"
      >
        {dateEditRow && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveLotDate(dateEditRow, dateEditValue);
            }}
          >
            <DialogHeader
              title="Edit expiry date"
              description="Leave the date empty to clear it. Clear the lot date when the lot should follow the item shelf life."
              onClose={closeDateEdit}
            />
            <div className="px-5 sm:px-6 py-5 space-y-4">
              <div className="text-sm text-[#5C4640]">
                <span className="block font-medium text-[#2F140D]">{cleanLedgerText(dateEditRow.name)}</span>
                <span className="block mt-0.5 tabular-price">{dateEditRow.lotId}</span>
              </div>
              {dateEditError && <AlertStrip>{dateEditError}</AlertStrip>}
              <div>
                <label htmlFor="expiry-edit-date" className={LABEL}>
                  Expiry date
                </label>
                <DatePicker
                  id="expiry-edit-date"
                  value={dateEditValue}
                  onChange={setDateEditValue}
                  disabled={savingKey !== null}
                  placeholder="Any date"
                  ariaLabel="Expiry date"
                />
                <p className="mt-1.5 text-xs text-[#5C4640]">
                  Current: {formatIsoDate(dateEditRow.expiryDate)}
                </p>
              </div>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeDateEdit}
                disabled={savingKey !== null}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingKey !== null} className={compactPrimary}>
                {savingKey === 'date' ? 'Saving' : 'Save Date'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(shelfEditRow)}
        onClose={closeShelfEdit}
        label="Edit shelf life"
        maxWidthClass="max-w-md"
      >
        {shelfEditRow && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveShelfLife(shelfEditRow, shelfEditValue);
            }}
          >
            <DialogHeader
              title="Edit shelf life"
              description="Whole days between 1 and 3650, or empty to clear it. Existing lots keep their dates."
              onClose={closeShelfEdit}
            />
            <div className="px-5 sm:px-6 py-5 space-y-4">
              <div className="text-sm text-[#5C4640]">
                <span className="block font-medium text-[#2F140D]">{cleanLedgerText(shelfEditRow.name)}</span>
                <span className="block mt-0.5">{kindLabel(shelfEditRow.kind)}</span>
              </div>
              {shelfEditError && <AlertStrip>{shelfEditError}</AlertStrip>}
              <div>
                <label htmlFor="shelf-life-days" className={LABEL}>
                  Shelf life (days)
                </label>
                <input
                  id="shelf-life-days"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={3650}
                  step={1}
                  value={shelfEditValue}
                  onChange={(e) => setShelfEditValue(e.target.value)}
                  disabled={savingKey !== null}
                  className={`${ADMIN_INPUT} tabular-price font-medium`}
                  placeholder="Empty to clear"
                />
              </div>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeShelfEdit}
                disabled={savingKey !== null}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingKey !== null} className={compactPrimary}>
                {savingKey === 'shelf' ? 'Saving' : 'Save Shelf Life'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(writeOffRow)}
        onClose={closeWriteOff}
        label="Write off expired lot"
        maxWidthClass="max-w-md"
      >
        {writeOffRow && (
          <form onSubmit={submitWriteOff}>
            <DialogHeader
              title="Write off expired lot"
              description={`${cleanLedgerText(writeOffRow.name)}, ${formatQty(
                writeOffRow.remainingQty,
                writeOffRow.unit
              )} remaining.${writeOffRow.expiryDate ? ` Expired on ${formatIsoDate(writeOffRow.expiryDate)}.` : ''}`}
              onClose={closeWriteOff}
            />

            <div className="px-5 sm:px-6 py-5 space-y-4">
              {writeOffError && <AlertStrip>{writeOffError}</AlertStrip>}
              <div>
                <label htmlFor="writeoff-qty" className={LABEL}>
                  Quantity to write off ({writeOffRow.unit})
                </label>
                <input
                  id="writeoff-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={writeOffRow.remainingQty}
                  step={1}
                  value={writeOffQty}
                  onChange={(e) => setWriteOffQty(e.target.value)}
                  disabled={writingOff}
                  className={`${ADMIN_INPUT} tabular-price font-medium`}
                />
                <p className="mt-1.5 text-xs text-[#5C4640]">
                  Prefilled with the full remaining quantity. Enter a smaller whole number for a partial write-off.
                </p>
              </div>

              <div>
                <label htmlFor="writeoff-note" className={LABEL}>
                  Note (optional)
                </label>
                <textarea
                  id="writeoff-note"
                  rows={2}
                  value={writeOffNote}
                  onChange={(e) => setWriteOffNote(e.target.value)}
                  disabled={writingOff}
                  placeholder="For example: passed its date in the chiller"
                  className={ADMIN_INPUT}
                />
              </div>

              <p className="text-xs text-[#5C4640]">
                This records a spoilage movement and a spoilage loss in Finance at the lot's unit cost.
              </p>
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeWriteOff}
                disabled={writingOff}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={writingOff} className={compactPrimary}>
                {writingOff ? 'Writing off' : `Write off ${writeOffQtyDisplay}`}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
