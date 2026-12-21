import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Minus, Plus, RefreshCw, Search, StickyNote, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStorefront } from '../../context/StorefrontContext';
import { cleanLedgerText, formatRp, formatShortDate } from '../../lib/format';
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

interface AdminSku {
  id: string;
  name: string;
  skuType: string;
  shape: string | null;
  isMolded: number;
  onHand: number;
  reserved: number;
  expiredQty: number;
  available: number;
  reorderLevel: number;
  movingAvgCostIdr: number;
  isLowStock: boolean;
  shelfLifeDays: number | null;
  estimatedBomUnitCostIdr: number;
  bom: Array<{
    rawMaterialId: string;
    rawName: string;
    unit: string;
    qtyPerUnit: number;
    unitCost: number;
  }>;
}

interface OverviewPayload {
  moldProfiles: Array<{ shape: string; label: string; cavitiesPerMold: number }>;
  skus: AdminSku[];
  recentBatches: Array<{
    id: string;
    skuName: string;
    shape: string | null;
    batchType: string;
    moldsUsed: number | null;
    theoreticalQty: number;
    goodQty: number;
    defectQty: number;
    defectReason: string | null;
    note?: string | null;
    totalMaterialCostIdr: number;
    effectiveUnitCostIdr: number;
    defectCostIdr: number;
    yieldRatePct: number;
    expiryDate: string | null;
    remainingQty: number;
    createdAt: string;
  }>;
}

interface MovementRow {
  id: string;
  skuId: string | null;
  rawMaterialId: string | null;
  skuName: string;
  rawMaterialName: string | null;
  rawMaterialUnit: string | null;
  movementType: string;
  qtyDeltaOnHand: number;
  qtyDeltaReserved: number;
  unitCostIdr: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string;
  createdAt: string;
}

type InventoryTab = 'finished' | 'batches' | 'ledger';
type BatchMode = 'molded_praline' | 'stable_production' | 'supplier_restock';

const INVENTORY_TABS: Array<{ id: InventoryTab; label: string }> = [
  { id: 'finished', label: 'Finished Goods' },
  { id: 'batches', label: 'Production' },
  { id: 'ledger', label: 'Stock History' },
];

const BATCH_MODES: Array<{ value: BatchMode; label: string }> = [
  { value: 'molded_praline', label: 'Molded' },
  { value: 'stable_production', label: 'Nama & Coins' },
  { value: 'supplier_restock', label: 'Box & Topper' },
];

const DEFECT_LABELS: Record<string, string> = {
  cracked_shell: 'Cracked shell',
  air_bubble: 'Air bubble',
  bloom: 'Fat or sugar bloom',
  leaked_ganache: 'Leaked ganache',
};

const MOVEMENT_LABELS: Record<string, string> = {
  PURCHASE: 'Purchase',
  PRODUCTION_IN: 'Production In',
  PRODUCTION_DEFECT: 'Production Defect',
  RESTOCK_IN: 'Restock In',
  RESERVE: 'Reserved',
  COMMIT_OUT: 'Order Paid',
  RELEASE_FAILED: 'Released (Declined)',
  RELEASE_EXPIRED: 'Reservation expired',
  CANCEL_RESTOCK: 'Restocked (Cancelled)',
  SPOILAGE: 'Spoilage',
  ADJUSTMENT: 'Adjustment',
};

const SKU_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'art_praline', label: 'Art Pralines' },
  { id: 'passion_praline', label: 'Passion Pralines' },
  { id: 'mendiant', label: 'Mendiants' },
  { id: 'nama', label: 'Nama' },
  { id: 'box_packaging', label: 'Packaging' },
  { id: 'topper', label: 'Toppers' },
];

const SKU_TYPE_LABELS: Record<string, string> = {
  art_praline: 'Art Praline',
  passion_praline: 'Passion Praline',
  mendiant: 'Mendiant',
  nama: 'Nama',
  box_packaging: 'Packaging',
  topper: 'Topper',
};

const PAGE_SIZE = 10;
const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';
const LABEL = 'block text-sm font-medium text-[#2F140D] mb-1.5';

function formatDefectReason(reason: string | null): string {
  if (!reason) return 'None';
  return cleanLedgerText(DEFECT_LABELS[reason] || reason.replace(/_/g, ' '));
}

function formatMovementType(type: string): string {
  return (
    MOVEMENT_LABELS[type] ||
    type
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Plain-language effect of a movement type, shown at the top of the stock movement pop-up. */
const MOVEMENT_EFFECTS: Record<string, string> = {
  PURCHASE: 'Stock added from a supplier purchase.',
  PRODUCTION_IN: 'Good units added to the shelf from a production batch.',
  PRODUCTION_DEFECT: 'Defective units taken out after inspection.',
  RESTOCK_IN: 'Stock added to the shelf.',
  RESERVE: 'Stock held for a pending order. On hand does not change yet.',
  COMMIT_OUT: 'The order was paid, so the stock left the shelf.',
  RELEASE_FAILED: 'The hold was removed after the payment failed.',
  RELEASE_EXPIRED: 'The hold was removed because the order expired unpaid.',
  CANCEL_RESTOCK: 'Stock returned to the shelf from a cancelled paid order.',
  SPOILAGE: 'Stock written off as spoilage.',
  ADJUSTMENT: 'Manual stock count correction.',
};

function movementEffect(type: string): string {
  return MOVEMENT_EFFECTS[type] || 'Stock quantity changed.';
}

/**
 * Machine-generated ledger lines repeat a code that the table already prints beside the row.
 * Only lines a person could have typed (free text on purchases, batch notes, write-off reasons)
 * count as staff notes. Keep in sync with the writers in api/src/routes/admin/inventory.ts and api/src/lib/inventory.ts.
 */
const SYSTEM_NOTE_PATTERNS: RegExp[] = [
  /^Purchased \d/,
  /^Sold in order\s/i,
  /^Committed stock on payment confirmation/i,
  /^Reserved for pending order\s/i,
  /^Auto-released reserved stock\b/i,
  /^Auto-released after (failed payment|expired payment)\b/i,
  /^Restocked from cancelled paid order\b/i,
  /^\d+ molds?\s*(?:\([^)]*\)\s*)?(?:→|to)\s*\d+ good \/ \d+ defect$/i,
  /^Yield-stable batch \(\+?\d+ units?\)$/i,
  /^Supplier restock \(\+?\d+\)$/i,
  /^\d+ defective pcs \(/i,
  /^Initial stock for new dynamic box\b/i,
  /^Initial stock for new event topper\b/i,
];

function hasStaffNote(movement: MovementRow): boolean {
  const note = movement.note.trim();
  if (!note) return false;
  if (SYSTEM_NOTE_PATTERNS.some((pattern) => pattern.test(note))) return false;
  // Fall back to the note matching what the API generated for this movement type.
  if ((movement.movementType === 'SPOILAGE' || movement.movementType === 'ADJUSTMENT') && /write-off|Manual count adjustment/i.test(note)) {
    return false;
  }
  return true;
}

function hasOrder(movement: MovementRow): boolean {
  return Boolean(movement.referenceType === 'order' || movement.referenceId);
}

function ledgerItemName(movement: MovementRow): string {
  return cleanLedgerText(movement.skuName || movement.rawMaterialName || '') || 'Stock item';
}

function formatLedgerQty(delta: number, unit?: string | null): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  return `${sign}${Math.abs(delta).toLocaleString('id-ID')}${unit ? ` ${unit}` : ''}`;
}

/** Quantity change cell content: no status dot, signed value with an arrow, and the kind of stock it touched. */
function ChangeCell({
  onHand,
  reserved,
  unit,
}: {
  onHand: number;
  reserved: number;
  unit?: string | null;
}) {
  const lines: Array<{ key: string; label: string; value: number }> = [];
  if (onHand !== 0) lines.push({ key: 'on-hand', label: 'On hand', value: onHand });
  if (reserved !== 0) lines.push({ key: 'reserved', label: 'Reserved', value: reserved });
  if (lines.length === 0) {
    return <span className="text-sm text-[#5C4640]">No change</span>;
  }
  return (
    <div className="space-y-1">
      {lines.map((line) => (
        <div key={line.key} className="flex items-baseline justify-end gap-2">
          <span className="text-xs text-[#5C4640]">{line.label}</span>
          <span
            className={`inline-flex items-center gap-1 tabular-price text-sm font-medium ${
              line.value > 0 ? 'text-[#2F140D]' : 'text-[#8A2B36]'
            }`}
          >
            {line.value > 0 ? (
              <ArrowUp className="h-3.5 w-3.5 text-[#356343]" aria-hidden="true" />
            ) : (
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {formatLedgerQty(line.value, unit)}
          </span>
        </div>
      ))}
    </div>
  );
}

function formatOrderDate(iso: string | undefined | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatOrderTime(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function ledgerReferenceText(movement: MovementRow): string {
  if (movement.referenceId) {
    if (movement.referenceId.startsWith('BATCH-')) return movement.referenceId.replace(/^BATCH-/, 'Batch ');
    return movement.referenceId;
  }
  if (hasOrder(movement)) return 'Order';
  return '';
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function formatExpiryDate(date: string | null): string {
  return date ? formatShortDate(date) : 'None';
}

function formatShelfLife(days: number | null): string {
  return days == null ? 'None' : `${days} days`;
}

function formatSkuCategory(sku: AdminSku): string {
  const label =
    SKU_TYPE_LABELS[sku.skuType] ||
    sku.skuType
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  return sku.shape ? `${label}, ${sku.shape}` : label;
}

function skuStockState(sku: AdminSku) {
  if (sku.available <= 0) {
    return { key: 0, dot: 'bg-[#8A2B36]', label: 'Out of stock' };
  }
  if (sku.isLowStock || sku.available <= sku.reorderLevel) {
    return { key: 1, dot: 'bg-[#8E5E1E]', label: 'Low stock' };
  }
  return { key: 2, dot: 'bg-[#356343]', label: 'In stock' };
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
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'error' | 'success';
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex flex-wrap items-center justify-between gap-3 ${className}`}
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
  closeLabel,
}: {
  title: string;
  description: React.ReactNode;
  onClose: () => void;
  closeLabel: string;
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
        aria-label={closeLabel}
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

export function AdminInventoryPage() {
  const { refreshStock } = useStorefront();
  const [tab, setTab] = useState<InventoryTab>('finished');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [query, setQuery] = useState('');
  const [skuFilter, setSkuFilter] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState('all');
  const [movementFilter, setMovementFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [moldDrafts, setMoldDrafts] = useState<Record<string, string>>({});
  const [savingMold, setSavingMold] = useState<string | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [spoilageOpen, setSpoilageOpen] = useState(false);
  const [moldOpen, setMoldOpen] = useState(false);
  const [detailMovementId, setDetailMovementId] = useState<string | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);

  // Layer 1 to Layer 2 Production Batch Form
  const [batchMode, setBatchMode] = useState<BatchMode>('molded_praline');
  const [batchSkuId, setBatchSkuId] = useState('pistachio');
  const [batchMolds, setBatchMolds] = useState('2');
  const [batchGood, setBatchGood] = useState('40');
  const [batchDefect, setBatchDefect] = useState('2');
  const [batchDefectReason, setBatchDefectReason] = useState('cracked_shell');
  const [batchCostOverride, setBatchCostOverride] = useState('');
  const [batchExpiry, setBatchExpiry] = useState('');
  const [batchNote, setBatchNote] = useState('');

  // Spoilage Form
  const [spoilSkuId, setSpoilSkuId] = useState('matcha');
  const [spoilQty, setSpoilQty] = useState('2');
  const [spoilNote, setSpoilNote] = useState('Chiller humidity bloom write-off');

  const loadAll = useCallback(async () => {
    const [ov, mv] = await Promise.all([
      apiFetch<OverviewPayload>('/api/admin/inventory/overview', { admin: true }),
      apiFetch<{ movements: MovementRow[] }>('/api/admin/inventory/movements', { admin: true }),
    ]);
    setOverview(ov);
    setMovements(mv.movements);
    setLoadError(null);
  }, []);

  useEffect(() => {
    // A refreshed list can drop the open movement; close the pop-up instead of leaving it blank.
    if (detailMovementId !== null && movements.some((movement) => movement.id === detailMovementId) === false && overview !== null) {
      setDetailMovementId(null);
    }
  }, [movements, detailMovementId, overview]);

  useEffect(() => {
    void loadAll().catch((err: unknown) => {
      setLoadError(getErrorMessage(err, 'Unable to load inventory data.'));
    });
  }, [loadAll]);

  useEffect(() => {
    if (detailMovementId === null) {
      // Closing the dialog: return focus to the reference control that opened it.
      const trigger = detailTriggerRef.current;
      detailTriggerRef.current = null;
      if (trigger && document.contains(trigger)) trigger.focus();
    }
  }, [detailMovementId]);

  const notify = (msg: string) => {
    setError(null);
    setBanner(msg);
    setTimeout(() => setBanner((cur) => (cur === msg ? null : cur)), 4500);
  };

  function openDetail(movementId: string, trigger: HTMLElement) {
    detailTriggerRef.current = trigger;
    setDetailMovementId(movementId);
  }

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await loadAll();
    } catch (err) {
      setLoadError(getErrorMessage(err, 'Unable to refresh inventory data.'));
    } finally {
      setRefreshing(false);
    }
  }

  if (!overview) {
    return (
      <div className="py-24 text-center">
        {loadError ? (
          <div className="space-y-4 max-w-xl mx-auto">
            <AlertStrip>{loadError}</AlertStrip>
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                void loadAll().catch((err: unknown) => {
                  setLoadError(getErrorMessage(err, 'Unable to load inventory data.'));
                });
              }}
              className={`px-5 inline-flex items-center justify-center ${ADMIN_PRIMARY_BUTTON}`}
            >
              Try Again
            </button>
          </div>
        ) : (
          <p role="status" className="text-sm text-[#5C4640]">
            Loading inventory
          </p>
        )}
      </div>
    );
  }

  const moldedSkus = overview.skus.filter((s) => s.isMolded === 1);
  const stableSkus = overview.skus.filter((s) => s.isMolded === 0);
  const activeBatchSku = overview.skus.find((s) => s.id === batchSkuId) || moldedSkus[0];
  const activeMoldCap = overview.moldProfiles.find((m) => m.shape === activeBatchSku?.shape)?.cavitiesPerMold || 24;

  const moldCountNum = Number(batchMolds);
  const goodQtyNum = Number(batchGood);
  const defectQtyNum = Number(batchDefect || 0);
  const goodQtyPreview = Number.isFinite(goodQtyNum) && goodQtyNum > 0 ? goodQtyNum : 0;
  const defectQtyPreview = Number.isFinite(defectQtyNum) && defectQtyNum > 0 ? defectQtyNum : 0;
  const theoreticalQty =
    batchMode === 'molded_praline'
      ? Number.isFinite(moldCountNum) && moldCountNum > 0
        ? moldCountNum * activeMoldCap
        : 0
      : goodQtyPreview;

  // Mirror the server: sum(qtyPerUnit * theoreticalQty * raw WAC) rounded once, not theoreticalQty * rounded unit cost.
  const bomLines = activeBatchSku?.bom || [];
  const bomBatchCost = bomLines.reduce((sum, line) => sum + line.qtyPerUnit * theoreticalQty * line.unitCost, 0);
  const estBomBatchCost = Math.round(
    bomBatchCost > 0 ? bomBatchCost : goodQtyPreview * (activeBatchSku?.movingAvgCostIdr || 7000)
  );
  const overrideRaw = batchCostOverride.trim();
  const overrideNum = Number(overrideRaw);
  const hasOverride = overrideRaw !== '' && Number.isFinite(overrideNum) && overrideNum > 0;
  const previewTotalCost = hasOverride ? Math.round(overrideNum) : estBomBatchCost;
  const previewEffectiveUnit = goodQtyPreview >= 1 ? Math.round(previewTotalCost / goodQtyPreview) : 0;
  // Mirror costing.ts: goodQty / (goodQty + defectQty), no 100% cap.
  const previewYieldPct =
    Math.round((goodQtyPreview / Math.max(1, goodQtyPreview + defectQtyPreview)) * 1000) / 10;

  function openBatchDialog() {
    setError(null);
    setBanner(null);
    setBatchOpen(true);
  }

  function closeBatchDialog() {
    setBatchOpen(false);
    setError(null);
  }

  function openSpoilageDialog() {
    setError(null);
    setBanner(null);
    setSpoilageOpen(true);
  }

  function closeSpoilageDialog() {
    setSpoilageOpen(false);
    setError(null);
  }

  function openMoldDialog() {
    setError(null);
    setBanner(null);
    setMoldOpen(true);
  }

  function closeMoldDialog() {
    setMoldOpen(false);
    setError(null);
  }

  async function handleLogBatch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ batchId: string; effectiveUnitCostIdr: number; yieldRatePct: number }>(
        '/api/admin/inventory/batches',
        {
          method: 'POST',
          admin: true,
          body: JSON.stringify({
            skuId: batchSkuId,
            batchType: batchMode,
            moldsUsed: batchMode === 'molded_praline' ? Number(batchMolds) : undefined,
            goodQty: Number(batchGood),
            defectQty: batchMode === 'molded_praline' ? Number(batchDefect || 0) : 0,
            defectReason: batchMode === 'molded_praline' ? batchDefectReason : undefined,
            totalMaterialCostIdr: overrideRaw !== '' ? overrideNum : undefined,
            expiryDate: batchExpiry.trim() || undefined,
            note: batchNote,
          }),
        }
      );
      notify(
        `Batch ${res.batchId} saved. Yield ${res.yieldRatePct}%, effective cost ${formatRp(res.effectiveUnitCostIdr)} per piece.`
      );
      setBatchCostOverride('');
      setBatchExpiry('');
      setBatchNote('');
      await Promise.all([loadAll(), refreshStock()]);
      setBatchOpen(false);
    } catch (err) {
      setBanner(null);
      setError(getErrorMessage(err, 'Unable to save production batch. Please try again.'));
    }
  }

  async function handleUpdateMold(shape: string, currentValue: string, savedValue: number) {
    setError(null);
    const trimmed = currentValue.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isInteger(parsed) || parsed < 6 || parsed > 60) {
      setMoldDrafts((prev) => ({ ...prev, [shape]: String(savedValue) }));
      setBanner(null);
      setError('Cavities per mold must be a whole number between 6 and 60.');
      return;
    }
    if (parsed === savedValue) {
      setMoldDrafts((prev) => ({ ...prev, [shape]: String(savedValue) }));
      return;
    }
    setSavingMold(shape);
    try {
      await apiFetch(`/api/admin/inventory/molds/${shape}`, {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ cavitiesPerMold: parsed }),
      });
      setMoldDrafts((prev) => ({ ...prev, [shape]: String(parsed) }));
      notify(`Updated ${shape} mold capacity to ${parsed} pieces per mold.`);
      await loadAll();
      setMoldDrafts((prev) => {
        const next = { ...prev };
        delete next[shape];
        return next;
      });
    } catch (err) {
      setMoldDrafts((prev) => ({ ...prev, [shape]: String(savedValue) }));
      setBanner(null);
      setError(getErrorMessage(err, 'Unable to update mold capacity. Please try again.'));
    } finally {
      setSavingMold(null);
    }
  }

  async function handleLogSpoilage(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/admin/inventory/adjustments', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          skuId: spoilSkuId,
          type: 'SPOILAGE',
          qtyDelta: -Math.abs(Number(spoilQty)),
          note: spoilNote,
        }),
      });
      notify('Spoilage write-off recorded in stock history and finance losses.');
      await Promise.all([loadAll(), refreshStock()]);
      setSpoilageOpen(false);
    } catch (err) {
      setBanner(null);
      setError(getErrorMessage(err, 'Unable to record spoilage. Please try again.'));
    }
  }

  const q = query.trim().toLowerCase();
  const trimmedQuery = query.trim();
  const activeDialogOpen = batchOpen || spoilageOpen || moldOpen || detailMovementId !== null;

  // Status values for the Finished Goods status filter (same keys as skuStockState).
  const STATUS_KEY: Record<number, string> = { 0: 'out', 1: 'low', 2: 'in' };

  const finishedList = overview.skus
    .map((sku, index) => ({
      sku,
      index,
      state: skuStockState(sku),
      category: formatSkuCategory(sku),
    }))
    .filter(({ sku, state, category }) => {
      if (skuFilter !== 'all' && sku.skuType !== skuFilter) return false;
      if (stockStatusFilter !== 'all' && STATUS_KEY[state.key] !== stockStatusFilter) return false;
      if (!q) return true;
      return `${cleanLedgerText(sku.name)} ${category} ${state.label}`.toLowerCase().includes(q);
    })
    .sort((a, b) => a.state.key - b.state.key || a.index - b.index);

  const batchList = overview.recentBatches.filter((batch) => {
    if (!q) return true;
    const haystack = `${batch.id} ${cleanLedgerText(batch.skuName)} ${formatDefectReason(
      batch.defectReason
    )} ${cleanLedgerText(batch.note || '')}`.toLowerCase();
    return haystack.includes(q);
  });

  const movementTypes = Array.from(new Set(movements.map((movement) => movement.movementType)));

  const ledgerList = movements.filter((movement) => {
    if (movementFilter !== 'ALL' && movement.movementType !== movementFilter) return false;
    if (!q) return true;
    const itemName = cleanLedgerText(movement.skuName || movement.rawMaterialName || '');
    const haystack = `${itemName} ${formatMovementType(movement.movementType)} ${
      movement.referenceId || ''
    } ${hasStaffNote(movement) ? cleanLedgerText(movement.note || '') : ''}`.toLowerCase();
    return haystack.includes(q);
  });

  const finishedPaged = paginateList(finishedList, page);
  const batchPaged = paginateList(batchList, page);
  const ledgerPaged = paginateList(ledgerList, page);

  // Stock history pop-up: the clicked movement plus every sibling movement that hangs off the same
  // reference, taken from the full movement list so search and type filters never hide rows here.
  const detailMovement = detailMovementId ? movements.find((movement) => movement.id === detailMovementId) ?? null : null;
  const detailSiblings = detailMovement
    ? movements.filter((movement) => {
        if (movement.id === detailMovement.id) return true;
        if (!detailMovement.referenceId || movement.referenceId !== detailMovement.referenceId) return false;
        // Prefer same reference type when the API supplies it, so an order code and a batch code can never mix.
        if (detailMovement.referenceType && movement.referenceType) {
          return movement.referenceType === detailMovement.referenceType;
        }
        return true;
      })
    : [];
  const detailStaffNotes = detailSiblings.filter(hasStaffNote);
  const detailHasOrder = detailMovement ? hasOrder(detailMovement) : false;
  const detailOrderCode = detailMovement?.referenceId || '';
  const detailTitle = detailMovement
    ? detailHasOrder
      ? detailOrderCode
      : ledgerItemName(detailMovement)
    : 'Stock movement';

  const lowStockCount = overview.skus.filter((sku) => skuStockState(sku).key === 1).length;
  const outOfStockCount = overview.skus.filter((sku) => skuStockState(sku).key === 0).length;
  const expiredUnits = overview.skus.reduce((sum, sku) => sum + sku.expiredQty, 0);

  // Status values for the Finished Goods status filter (same keys as skuStockState).
  const STATUS_FILTERS: Array<{ value: string; label: string }> = [
    { value: 'all', label: 'All statuses' },
    { value: 'in', label: 'In stock' },
    { value: 'low', label: 'Low stock' },
    { value: 'out', label: 'Out of stock' },
  ];

  const inventoryStats = [
    { label: 'Total Products', value: overview.skus.length, dot: 'bg-[#2F140D]' },
    { label: 'Low Stock', value: lowStockCount, dot: 'bg-[#8E5E1E]' },
    { label: 'Out of Stock', value: outOfStockCount, dot: 'bg-[#8A2B36]' },
    { label: 'Expired Units', value: expiredUnits, dot: 'bg-[#6B232D]' },
  ];

  const tabCount = (id: InventoryTab) =>
    id === 'finished'
      ? overview.skus.length
      : id === 'batches'
        ? overview.recentBatches.length
        : movements.length;

  const hasActiveFilter =
    q !== '' ||
    (tab === 'finished' && skuFilter !== 'all') ||
    (tab === 'finished' && stockStatusFilter !== 'all') ||
    (tab === 'ledger' && movementFilter !== 'ALL');

  const searchPlaceholder =
    tab === 'finished'
      ? 'Product or category'
      : tab === 'batches'
        ? 'Batch, product, or note'
        : 'Item, type, or reference';

  const emptyTitle =
    tab === 'finished'
      ? 'No products match'
      : tab === 'batches'
        ? 'No batches match'
        : 'No stock entries match';

  const emptyMessage =
    tab === 'finished'
      ? q
        ? `No products match "${trimmedQuery}". Adjust the search, category, or status filter.`
        : skuFilter !== 'all'
          ? 'No products in this category. Choose another category to see more.'
          : stockStatusFilter !== 'all'
            ? 'No products with this stock status. Choose another status to see more.'
            : 'Finished products appear here once they are stocked.'
      : tab === 'batches'
        ? q
          ? `No batches match "${trimmedQuery}". Adjust the search to see more.`
          : 'Production batches appear here after you record a batch.'
        : q || movementFilter !== 'ALL'
          ? 'No stock movements match these filters. Adjust the search or movement type.'
          : 'Stock movements appear here after purchases, batches, or orders update stock.';

  const quietLink = `text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] transition-colors rounded-[6px] min-h-[44px] px-1 inline-flex items-center ${FOCUS_RING}`;
  const compactPrimary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;
  const compactSecondary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;

  function handleTabChange(next: InventoryTab) {
    setTab(next);
    setQuery('');
    setSkuFilter('all');
    setStockStatusFilter('all');
    setMovementFilter('ALL');
    setPage(1);
  }

  function clearFilters() {
    setQuery('');
    setSkuFilter('all');
    setStockStatusFilter('all');
    setMovementFilter('ALL');
    setPage(1);
  }

  function renderEmptyState() {
    return (
      <div className="py-16 px-4 text-center">
        <h2 className="text-[#2F140D]">{emptyTitle}</h2>
        <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">{emptyMessage}</p>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={clearFilters}
            className={`mt-5 px-5 py-2.5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
          >
            Clear search and filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-6 border-b border-[#E6DDD6]">
        <h1 className="font-semibold text-[#2F140D]">Inventory</h1>
        <p className="text-sm text-[#5C4640] mt-1">
          Track finished stock, production batches, and stock history.
        </p>
      </div>

      {/* Section heading + real actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="inventory-list-heading" className="text-xl font-semibold text-[#2F140D]">
          All Inventory
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className={compactSecondary}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            {refreshing ? 'Refreshing' : 'Refresh'}
          </button>
          {tab === 'finished' && (
            <button type="button" onClick={openSpoilageDialog} className={compactSecondary}>
              <Minus className="w-4 h-4" aria-hidden="true" />
              Record Spoilage
            </button>
          )}
          {tab === 'batches' && (
            <>
              <button type="button" onClick={openMoldDialog} className={compactSecondary}>
                Mold Capacities
              </button>
              <button type="button" onClick={openBatchDialog} className={compactPrimary}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Record Batch
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary cards */}
      <section aria-label="Inventory summary" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {inventoryStats.map((card) => (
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
            <button type="button" onClick={() => void handleRefresh()} className={quietLink}>
              Try Again
            </button>
          }
        >
          {loadError}
        </AlertStrip>
      )}

      {!activeDialogOpen && error && <AlertStrip>{error}</AlertStrip>}
      {!activeDialogOpen && banner && <AlertStrip tone="success">{banner}</AlertStrip>}

      {/* Inventory panel: tabs, toolbar, table, footer */}
      <section aria-labelledby="inventory-list-heading" className={`${PANEL} overflow-hidden`}>
        <div className="px-4 sm:px-5 pt-2">
          <UnderlineTabs
            label="Inventory sections"
            value={tab}
            panelId="inventory-panel"
            onChange={handleTabChange}
            options={INVENTORY_TABS.map((item) => ({
              value: item.id,
              label: (
                <span className="inline-flex items-baseline gap-1.5">
                  {item.label}
                  <span className="text-xs font-normal tabular-price opacity-80">{tabCount(item.id)}</span>
                </span>
              ),
            }))}
          />
        </div>

        <div id="inventory-panel" role="tabpanel" aria-label="Inventory sections">
          <div
            className={`px-4 sm:px-5 pt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:flex-nowrap ${
              tab === 'ledger' ? 'sm:justify-start' : ''
            }`}
          >
            {tab === 'ledger' ? (
              /* Stock History: search and movement type sit side by side in one row. */
              <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:flex-1 sm:max-w-md">
                  <Search
                    className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="inventory-search"
                    aria-label="Search stock history"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Item, type, or reference"
                    className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                  />
                </div>
                <div className="w-full sm:w-56">
                  <AdminSelect
                    id="inventory-type-filter"
                    value={movementFilter}
                    onValueChange={(v) => {
                      setMovementFilter(v);
                      setPage(1);
                    }}
                    ariaLabel="Movement type"
                    options={[
                      { value: 'ALL', label: 'All types' },
                      ...movementTypes.map((type) => ({ value: type, label: formatMovementType(type) })),
                    ]}
                  />
                </div>
              </div>
            ) : (
              <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:flex-nowrap">
                <div className="w-full sm:w-72 sm:flex-none">
                  <label htmlFor="inventory-search" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                    Search Inventory
                  </label>
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="inventory-search"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(1);
                      }}
                      placeholder={searchPlaceholder}
                      className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                    />
                  </div>
                </div>

                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-none sm:flex-row sm:items-end">
                  {tab === 'finished' && (
                    <div className="w-full sm:w-48 sm:flex-none">
                      <label
                        htmlFor="inventory-category-filter"
                        className="block text-sm font-medium text-[#2F140D] mb-1.5"
                      >
                        Category
                      </label>
                      <AdminSelect
                        id="inventory-category-filter"
                        value={skuFilter}
                        onValueChange={(v) => {
                          setSkuFilter(v);
                          setPage(1);
                        }}
                        options={SKU_FILTERS.map((category) => ({
                          value: category.id,
                          label: category.id === 'all' ? 'All categories' : category.label,
                        }))}
                      />
                    </div>
                  )}

                  {tab === 'finished' && (
                    <div className="w-full sm:w-48 sm:flex-none">
                      <label
                        htmlFor="inventory-status-filter"
                        className="block text-sm font-medium text-[#2F140D] mb-1.5"
                      >
                        Status
                      </label>
                      <AdminSelect
                        id="inventory-status-filter"
                        value={stockStatusFilter}
                        onValueChange={(v) => {
                          setStockStatusFilter(v);
                          setPage(1);
                        }}
                        options={STATUS_FILTERS}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {tab === 'finished' &&
            (finishedList.length === 0 ? (
              renderEmptyState()
            ) : (
              <>
                {/* Finished goods desktop table */}
                <div className="hidden xl:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <caption className="sr-only">Finished goods stock</caption>
                    <thead>
                      <tr className="border-b border-[#E6DDD6]">
                        <th scope="col" className="py-3.5 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Product
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Status
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Available
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Reorder Level
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Shelf Life
                        </th>
                        <th scope="col" className="py-3.5 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Average Cost
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DDD6]">
                      {finishedPaged.pageItems.map(({ sku, state, category }) => (
                        <tr key={sku.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                          <th scope="row" className="py-3.5 pl-5 pr-3 align-middle font-normal">
                            <div className="font-medium text-[#2F140D]">{cleanLedgerText(sku.name)}</div>
                            <div className="text-xs text-[#5C4640] mt-0.5">{category}</div>
                          </th>
                          <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 text-[#2F140D]">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${state.dot}`} aria-hidden="true" />
                              <span>{state.label}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            <div className="font-medium text-[#2F140D] tabular-price">{sku.available}</div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price">
                              {sku.onHand} on hand, {sku.reserved} reserved
                            </div>
                            {sku.expiredQty > 0 && (
                              <div className="inline-flex items-center gap-1.5 text-xs text-[#5C4640] mt-0.5 tabular-price">
                                <span className="w-2 h-2 rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                                {sku.expiredQty} expired
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#2F140D] whitespace-nowrap">
                            {sku.reorderLevel}
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#5C4640] whitespace-nowrap">
                            {formatShelfLife(sku.shelfLifeDays)}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 align-middle text-right tabular-price font-medium text-[#2F140D] whitespace-nowrap">
                            {formatRp(sku.movingAvgCostIdr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Finished goods stacked rows */}
                <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                  {finishedPaged.pageItems.map(({ sku, state, category }) => (
                    <li key={sku.id} className="p-4 sm:p-5 hover:bg-[#F5EFEA]/50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#2F140D]">{cleanLedgerText(sku.name)}</p>
                          <p className="text-xs text-[#5C4640] mt-0.5">{category}</p>
                        </div>
                        <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                          {formatRp(sku.movingAvgCostIdr)}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5C4640]">
                        <span className="inline-flex items-center gap-2 font-medium text-[#2F140D]">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${state.dot}`} aria-hidden="true" />
                          {state.label}
                        </span>
                        <span className="tabular-price font-medium text-[#2F140D]">{sku.available} available</span>
                        <span className="tabular-price">
                          {sku.onHand} on hand, {sku.reserved} reserved
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#5C4640] tabular-price flex flex-wrap gap-x-3 gap-y-1">
                        <span>Reorder at {sku.reorderLevel}</span>
                        <span>Shelf life {formatShelfLife(sku.shelfLifeDays)}</span>
                      </p>
                      {sku.expiredQty > 0 && (
                        <p className="inline-flex items-center gap-1.5 text-xs text-[#5C4640] mt-1.5 tabular-price">
                          <span className="w-2 h-2 rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                          {sku.expiredQty} expired
                        </p>
                      )}
                    </li>
                  ))}
                </ul>

                <PaginationFooter
                  label="Finished goods pagination"
                  singular="product"
                  plural="products"
                  resultStart={finishedPaged.resultStart}
                  resultEnd={finishedPaged.resultEnd}
                  total={finishedPaged.total}
                  currentPage={finishedPaged.currentPage}
                  totalPages={finishedPaged.totalPages}
                  onPage={setPage}
                />
              </>
            ))}

          {tab === 'batches' &&
            (batchList.length === 0 ? (
              renderEmptyState()
            ) : (
              <>
                {/* Production batches desktop table */}
                <div className="hidden xl:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <caption className="sr-only">Production batches</caption>
                    <thead>
                      <tr className="border-b border-[#E6DDD6]">
                        <th scope="col" className="py-3.5 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Product
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Expiry
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Remaining
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Yield
                        </th>
                        <th scope="col" className="py-3.5 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Effective Cost
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DDD6]">
                      {batchPaged.pageItems.map((batch) => (
                        <tr key={batch.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                          <th scope="row" className="py-3.5 pl-5 pr-3 align-middle font-normal max-w-[300px]">
                            <div className="font-medium text-[#2F140D]">{cleanLedgerText(batch.skuName)}</div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price break-words">
                              {batch.id}, {formatShortDate(batch.createdAt)}
                            </div>
                          </th>
                          <td className="py-3.5 px-3 align-middle tabular-price text-[#5C4640] whitespace-nowrap">
                            {formatExpiryDate(batch.expiryDate)}
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#2F140D] whitespace-nowrap">
                            {batch.remainingQty} / {batch.goodQty} pcs
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            <div className="font-medium text-[#2F140D] tabular-price">{batch.yieldRatePct}%</div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price">
                              {batch.goodQty} of {batch.theoreticalQty} good
                            </div>
                            {batch.defectQty > 0 && (
                              <div className="inline-flex items-center gap-1.5 text-xs text-[#5C4640] mt-0.5 tabular-price whitespace-normal text-left">
                                <span className="w-2 h-2 rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                                <span>
                                  {batch.defectQty} {batch.defectQty === 1 ? 'defect' : 'defects'},{' '}
                                  {formatDefectReason(batch.defectReason)}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 align-middle text-right whitespace-nowrap">
                            <div className="font-medium text-[#2F140D] tabular-price">
                              {formatRp(batch.effectiveUnitCostIdr)}
                            </div>
                            {batch.defectCostIdr > 0 && (
                              <div className="text-xs text-[#5C4640] mt-0.5 tabular-price">
                                Defect loss {formatRp(batch.defectCostIdr)}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Production batches stacked rows */}
                <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                  {batchPaged.pageItems.map((batch) => (
                    <li key={batch.id} className="p-4 sm:p-5 hover:bg-[#F5EFEA]/50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#2F140D]">{cleanLedgerText(batch.skuName)}</p>
                          <p className="text-xs text-[#5C4640] mt-0.5 tabular-price break-words">
                            {batch.id}, {formatShortDate(batch.createdAt)}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                          {formatRp(batch.effectiveUnitCostIdr)}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5C4640] tabular-price">
                        <span className="font-medium text-[#2F140D]">
                          {batch.remainingQty} / {batch.goodQty} pcs left
                        </span>
                        <span className="font-medium text-[#2F140D]">Yield {batch.yieldRatePct}%</span>
                        <span>
                          {batch.goodQty} of {batch.theoreticalQty} good
                        </span>
                      </div>
                      {batch.defectQty > 0 && (
                        <p className="inline-flex items-start gap-1.5 text-xs text-[#5C4640] mt-1.5 tabular-price">
                          <span className="w-2 h-2 mt-1 rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                          <span>
                            {batch.defectQty} {batch.defectQty === 1 ? 'defect' : 'defects'},{' '}
                            {formatDefectReason(batch.defectReason)}
                          </span>
                        </p>
                      )}
                      <p className="mt-1.5 text-xs text-[#5C4640] tabular-price flex flex-wrap gap-x-3 gap-y-1">
                        <span>Expiry {formatExpiryDate(batch.expiryDate)}</span>
                        {batch.defectCostIdr > 0 && <span>Defect loss {formatRp(batch.defectCostIdr)}</span>}
                      </p>
                    </li>
                  ))}
                </ul>

                <PaginationFooter
                  label="Production batches pagination"
                  singular="batch"
                  plural="batches"
                  resultStart={batchPaged.resultStart}
                  resultEnd={batchPaged.resultEnd}
                  total={batchPaged.total}
                  currentPage={batchPaged.currentPage}
                  totalPages={batchPaged.totalPages}
                  onPage={setPage}
                />
              </>
            ))}

          {tab === 'ledger' &&
            (ledgerList.length === 0 ? (
              renderEmptyState()
            ) : (
              <>
                {/* Stock history desktop table. The Reference cell opens the detail dialog for every row:
                    an order code as a link, "View note" when a staff note exists, otherwise an em dash. */}
                <div className="hidden xl:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <caption className="sr-only">Stock history</caption>
                    <thead>
                      <tr className="border-b border-[#E6DDD6]">
                        <th scope="col" className="py-3.5 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Date
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Item
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Type
                        </th>
                        <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                          Change
                        </th>
                        <th scope="col" className="py-3.5 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                          Reference
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DDD6]">
                      {ledgerPaged.pageItems.map((movement) => {
                        const itemName = ledgerItemName(movement);
                        const staffNote = hasStaffNote(movement);
                        const order = hasOrder(movement);
                        return (
                          <tr key={movement.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                            <td className="py-3.5 pl-5 pr-3 align-middle tabular-price text-[#5C4640] whitespace-nowrap">
                              {formatShortDate(movement.createdAt)}
                            </td>
                            <th scope="row" className="py-3.5 px-3 align-middle font-medium text-[#2F140D] max-w-[240px]">
                              {itemName}
                            </th>
                            <td className="py-3.5 px-3 align-middle text-[#5C4640] whitespace-nowrap">
                              {formatMovementType(movement.movementType)}
                            </td>
                            <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                              <ChangeCell
                                onHand={movement.qtyDeltaOnHand}
                                reserved={movement.qtyDeltaReserved}
                                unit={movement.rawMaterialUnit}
                              />
                            </td>
                            <td className="py-3.5 pl-3 pr-5 align-middle whitespace-nowrap">
                              {order ? (
                                <button
                                  type="button"
                                  onClick={(e) => openDetail(movement.id, e.currentTarget)}
                                  aria-haspopup="dialog"
                                  className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 -mx-2 min-h-[44px] tabular-price text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] cursor-pointer ${FOCUS_RING}`}
                                >
                                  {ledgerReferenceText(movement)}
                                  {staffNote && (
                                    <StickyNote
                                      className="h-4 w-4 text-[#5C4640]"
                                      aria-label="has a staff note"
                                      role="img"
                                    />
                                  )}
                                </button>
                              ) : staffNote ? (
                                <button
                                  type="button"
                                  onClick={(e) => openDetail(movement.id, e.currentTarget)}
                                  aria-haspopup="dialog"
                                  className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 -mx-2 min-h-[44px] text-sm font-medium text-[#2F140D] hover:bg-[#F5EFEA] cursor-pointer ${FOCUS_RING}`}
                                >
                                  <StickyNote className="h-4 w-4 text-[#5C4640]" aria-hidden="true" />
                                  View note
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => openDetail(movement.id, e.currentTarget)}
                                  aria-haspopup="dialog"
                                  aria-label={`View details for ${itemName}`}
                                  title="View details"
                                  className={`inline-flex h-11 w-11 -mx-2 items-center justify-center rounded-[6px] text-sm text-[#5C4640] hover:bg-[#F5EFEA] hover:text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                                >
                                  <span aria-hidden="true">&mdash;</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Stock history stacked rows */}
                <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                  {ledgerPaged.pageItems.map((movement) => {
                    const itemName = ledgerItemName(movement);
                    const staffNote = hasStaffNote(movement);
                    const order = hasOrder(movement);
                    return (
                      <li key={movement.id} className="p-4 sm:p-5 hover:bg-[#F5EFEA]/50 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[#2F140D]">{itemName}</p>
                            <p className="text-xs text-[#5C4640] mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                              <span>{formatMovementType(movement.movementType)}</span>
                              <span className="tabular-price">{formatShortDate(movement.createdAt)}</span>
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <ChangeCell
                              onHand={movement.qtyDeltaOnHand}
                              reserved={movement.qtyDeltaReserved}
                              unit={movement.rawMaterialUnit}
                            />
                          </div>
                        </div>
                        <div className="mt-2">
                          {order ? (
                            <button
                              type="button"
                              onClick={(e) => openDetail(movement.id, e.currentTarget)}
                              aria-haspopup="dialog"
                              className={`inline-flex items-center gap-1.5 rounded-[6px] min-h-[44px] tabular-price text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] cursor-pointer ${FOCUS_RING}`}
                            >
                              {ledgerReferenceText(movement)}
                              {staffNote && (
                                <StickyNote
                                  className="h-4 w-4 text-[#5C4640]"
                                  aria-label="has a staff note"
                                  role="img"
                                />
                              )}
                            </button>
                          ) : staffNote ? (
                            <button
                              type="button"
                              onClick={(e) => openDetail(movement.id, e.currentTarget)}
                              aria-haspopup="dialog"
                              className={`inline-flex items-center gap-1.5 rounded-[6px] min-h-[44px] text-sm font-medium text-[#2F140D] hover:bg-[#F5EFEA] px-2 -mx-2 cursor-pointer ${FOCUS_RING}`}
                            >
                              <StickyNote className="h-4 w-4 text-[#5C4640]" aria-hidden="true" />
                              View note
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => openDetail(movement.id, e.currentTarget)}
                              aria-haspopup="dialog"
                              aria-label={`View details for ${itemName}`}
                              title="View details"
                              className={`inline-flex min-h-[44px] items-center rounded-[6px] px-2 -mx-2 text-sm text-[#5C4640] hover:bg-[#F5EFEA] hover:text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                            >
                              <span aria-hidden="true">&mdash;</span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <PaginationFooter
                  label="Stock history pagination"
                  singular="entry"
                  plural="entries"
                  resultStart={ledgerPaged.resultStart}
                  resultEnd={ledgerPaged.resultEnd}
                  total={ledgerPaged.total}
                  currentPage={ledgerPaged.currentPage}
                  totalPages={ledgerPaged.totalPages}
                  onPage={setPage}
                />
              </>
            ))}
        </div>
      </section>

      {/* Mold Capacities Dialog */}
      <Dialog open={moldOpen} onClose={closeMoldDialog} label="Mold Capacities" maxWidthClass="max-w-xl">
        <DialogHeader
          title="Mold Capacities"
          description="Set how many pieces each mold shape yields per pour. Changes save when you leave a field."
          onClose={closeMoldDialog}
          closeLabel="Close mold capacities"
        />
        {(error || banner) && (
          <div className="px-5 sm:px-6 pt-4 space-y-3">
            {error && <AlertStrip>{error}</AlertStrip>}
            {banner && <AlertStrip tone="success">{banner}</AlertStrip>}
          </div>
        )}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          {overview.moldProfiles.map((mold) => (
            <div
              key={mold.shape}
              className="flex items-center justify-between gap-4 border-b border-[#E6DDD6] pb-4 last:border-b-0 last:pb-0"
            >
              <div className="min-w-0">
                <label htmlFor={`mold-${mold.shape}`} className="block font-medium capitalize text-[#2F140D]">
                  {mold.shape}
                </label>
                <p className="text-xs text-[#5C4640] mt-0.5">{mold.label}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  id={`mold-${mold.shape}`}
                  type="number"
                  value={moldDrafts[mold.shape] ?? String(mold.cavitiesPerMold)}
                  min={6}
                  max={60}
                  step={1}
                  disabled={savingMold === mold.shape}
                  onChange={(e) => setMoldDrafts((prev) => ({ ...prev, [mold.shape]: e.target.value }))}
                  onBlur={(e) => {
                    void handleUpdateMold(mold.shape, e.target.value, mold.cavitiesPerMold);
                  }}
                  className={`${ADMIN_INPUT} w-24 text-center tabular-price font-medium`}
                  aria-label={`${mold.shape} pieces per mold`}
                />
                <span className="text-sm text-[#5C4640] whitespace-nowrap">pcs / mold</span>
              </div>
            </div>
          ))}
        </div>
        <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex justify-end">
          <button type="button" onClick={closeMoldDialog} className={`px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}>
            Done
          </button>
        </div>
      </Dialog>

      {/* Record Spoilage Dialog */}
      <Dialog open={spoilageOpen} onClose={closeSpoilageDialog} label="Record Spoilage" maxWidthClass="max-w-lg">
        <DialogHeader
          title="Record Spoilage"
          description="Deduct damaged or expired items and log the loss in Finance."
          onClose={closeSpoilageDialog}
          closeLabel="Close record spoilage"
        />
        <form onSubmit={handleLogSpoilage}>
          <div className="px-5 sm:px-6 py-5 space-y-4">
            {error && <AlertStrip>{error}</AlertStrip>}
            <div>
              <label htmlFor="spoil-sku" className={LABEL}>
                Product
              </label>
              <AdminSelect
                id="spoil-sku"
                value={spoilSkuId}
                onValueChange={setSpoilSkuId}
                options={overview.skus.map((sku) => ({
                  value: sku.id,
                  label: `${cleanLedgerText(sku.name)} (${sku.available} available)`,
                }))}
              />
            </div>
            <div>
              <label htmlFor="spoil-qty" className={LABEL}>
                Quantity Lost
              </label>
              <input
                id="spoil-qty"
                type="number"
                min={1}
                value={spoilQty}
                onChange={(e) => setSpoilQty(e.target.value)}
                className={`${ADMIN_INPUT} tabular-price font-medium`}
              />
            </div>
            <div>
              <label htmlFor="spoil-note" className={LABEL}>
                Reason
              </label>
              <input
                id="spoil-note"
                value={spoilNote}
                onChange={(e) => setSpoilNote(e.target.value)}
                className={ADMIN_INPUT}
              />
            </div>
          </div>
          <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={closeSpoilageDialog}
              className={`px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-5 inline-flex items-center justify-center ${ADMIN_PRIMARY_BUTTON}`}
            >
              Record Write-Off
            </button>
          </div>
        </form>
      </Dialog>

      {/* Record Production Batch Dialog */}
      <Dialog
        open={batchOpen}
        onClose={closeBatchDialog}
        label="Record Production Batch"
        maxWidthClass="max-w-3xl"
      >
        <DialogHeader
          title="Record Production Batch"
          description="Log a molded batch, stable production, or supplier restock."
          onClose={closeBatchDialog}
          closeLabel="Close record batch"
        />
        <form onSubmit={handleLogBatch}>
          <div className="px-5 sm:px-6 py-5 space-y-5">
            {error && <AlertStrip>{error}</AlertStrip>}

            <UnderlineTabs
              label="Batch mode"
              value={batchMode}
              onChange={(mode) => {
                setBatchMode(mode);
                const pool = mode === 'molded_praline' ? moldedSkus : stableSkus;
                if (pool[0]) setBatchSkuId(pool[0].id);
              }}
              options={BATCH_MODES}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <label htmlFor="batch-sku" className={LABEL}>
                    Product
                  </label>
                  <AdminSelect
                    id="batch-sku"
                    value={batchSkuId}
                    onValueChange={setBatchSkuId}
                    options={(batchMode === 'molded_praline' ? moldedSkus : stableSkus).map((sku) => ({
                      value: sku.id,
                      label: `${cleanLedgerText(sku.name)} ${sku.shape ? `(${sku.shape})` : ''}, ${sku.available} available`,
                    }))}
                  />
                </div>

                {batchMode === 'molded_praline' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label htmlFor="batch-molds" className={LABEL}>
                          Molds Used
                        </label>
                        <input
                          id="batch-molds"
                          type="number"
                          min={1}
                          max={20}
                          value={batchMolds}
                          onChange={(e) => {
                            setBatchMolds(e.target.value);
                            const th = Math.max(1, Number(e.target.value || 1)) * activeMoldCap;
                            setBatchGood(String(Math.max(1, th - Number(batchDefect || 0))));
                          }}
                          className={`${ADMIN_INPUT} tabular-price font-medium`}
                        />
                      </div>
                      <div>
                        <label htmlFor="batch-good" className={LABEL}>
                          Good Pieces
                        </label>
                        <input
                          id="batch-good"
                          type="number"
                          min={1}
                          value={batchGood}
                          onChange={(e) => setBatchGood(e.target.value)}
                          className={`${ADMIN_INPUT} tabular-price font-medium`}
                        />
                      </div>
                      <div>
                        <label htmlFor="batch-defect" className={LABEL}>
                          Defect Pieces
                        </label>
                        <input
                          id="batch-defect"
                          type="number"
                          min={0}
                          value={batchDefect}
                          onChange={(e) => setBatchDefect(e.target.value)}
                          className={`${ADMIN_INPUT} tabular-price font-medium`}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-[#5C4640] tabular-price">
                      Current mold capacity: {activeMoldCap} pieces per mold.
                    </p>
                  </>
                ) : (
                  <div>
                    <label htmlFor="batch-qty" className={LABEL}>
                      Quantity Produced or Restocked
                    </label>
                    <input
                      id="batch-qty"
                      type="number"
                      min={1}
                      value={batchGood}
                      onChange={(e) => setBatchGood(e.target.value)}
                      className={`${ADMIN_INPUT} tabular-price font-medium`}
                    />
                  </div>
                )}

                <div
                  className={
                    batchMode === 'molded_praline' && Number(batchDefect) > 0
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
                      : ''
                  }
                >
                  {batchMode === 'molded_praline' && Number(batchDefect) > 0 && (
                    <div>
                      <label htmlFor="batch-defect-reason" className={LABEL}>
                        Defect Reason
                      </label>
                      <AdminSelect
                        id="batch-defect-reason"
                        value={batchDefectReason}
                        onValueChange={setBatchDefectReason}
                        options={[
                          { value: 'cracked_shell', label: 'Cracked shell' },
                          { value: 'air_bubble', label: 'Air bubble' },
                          { value: 'bloom', label: 'Fat or sugar bloom' },
                          { value: 'leaked_ganache', label: 'Leaked ganache' },
                        ]}
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="batch-cost-override" className={LABEL}>
                      Material Cost Override
                    </label>
                    <input
                      id="batch-cost-override"
                      type="number"
                      value={batchCostOverride}
                      onChange={(e) => setBatchCostOverride(e.target.value)}
                      placeholder={`Auto ${formatRp(estBomBatchCost)}`}
                      className={`${ADMIN_INPUT} tabular-price`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="batch-expiry" className={LABEL}>
                      Expiry Date (optional)
                    </label>
                    <DatePicker
                      id="batch-expiry"
                      value={batchExpiry}
                      onChange={setBatchExpiry}
                      placeholder="Any date"
                      ariaLabel="Expiry Date"
                    />
                    <p id="batch-expiry-hint" className="mt-1.5 text-xs text-[#5C4640]">
                      {activeBatchSku?.shelfLifeDays != null
                        ? `Leave empty to use the shelf life of ${activeBatchSku.shelfLifeDays} days from today.`
                        : 'Leave empty for no expiry date.'}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="batch-note" className={LABEL}>
                      Batch Note (optional)
                    </label>
                    <input
                      id="batch-note"
                      value={batchNote}
                      onChange={(e) => setBatchNote(e.target.value)}
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="px-4 sm:px-5 py-4 sm:py-5 bg-[#F5EFEA] rounded-[6px] text-sm space-y-3">
                  <div className="font-medium text-[#2F140D]">Live Yield &amp; Cost Summary</div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#5C4640]">Expected Output</span>
                    <span className="tabular-price font-semibold text-[#2F140D]">{theoreticalQty} pcs</span>
                  </div>
                  {batchMode === 'molded_praline' && (
                    <div className="flex justify-between gap-4">
                      <span className="text-[#5C4640]">Good Yield</span>
                      <span className="tabular-price font-semibold text-[#2F140D] inline-flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            previewYieldPct >= 90 ? 'bg-[#356343]' : 'bg-[#8E5E1E]'
                          }`}
                          aria-hidden="true"
                        />
                        {previewYieldPct}%
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-[#5C4640]">Batch Material Cost</span>
                    <span className="tabular-price font-semibold text-[#2F140D] text-right">
                      {formatRp(previewTotalCost)}
                      {hasOverride && <span className="text-[#5C4640] font-normal"> (manual override)</span>}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 pt-2.5 border-t border-[#E6DDD6]">
                    <span className="text-[#5C4640]">Effective Cost</span>
                    <span className="tabular-price font-semibold text-[#2F140D]">
                      {formatRp(previewEffectiveUnit)} / piece
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={closeBatchDialog}
              className={`px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-5 inline-flex items-center justify-center ${ADMIN_PRIMARY_BUTTON}`}
            >
              Record Batch
            </button>
          </div>
        </form>
      </Dialog>

      {/* Stock movement detail: header, staff note, every item on the same order/reference, View order. */}
      <Dialog
        open={detailMovement !== null}
        onClose={() => setDetailMovementId(null)}
        label={`Stock movement ${detailTitle}`}
        maxWidthClass="max-w-2xl"
      >
        {detailMovement && (
          <>
            <DialogHeader
              title={detailTitle}
              description={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{formatMovementType(detailMovement.movementType)}</span>
                  <span aria-hidden="true">&#183;</span>
                  <span className="tabular-price">{formatOrderDate(detailMovement.createdAt)}</span>
                  <span aria-hidden="true">&#183;</span>
                  <span className="tabular-price">{formatOrderTime(detailMovement.createdAt)} WITA</span>
                </span>
              }
              onClose={() => setDetailMovementId(null)}
              closeLabel="Close stock movement details"
            />

            <div className="px-5 sm:px-6 py-5 space-y-5">
              <section className="rounded-[6px] border border-[#E6DDD6] px-4 py-3">
                <h3 className="text-xs font-medium text-[#5C4640]">What changed</h3>
                <p className="mt-1 text-sm font-normal text-[#2F140D]">{movementEffect(detailMovement.movementType)}</p>
                <p className="mt-1 text-xs text-[#5C4640]">Each row below lists every stock change recorded under this {detailHasOrder ? 'order' : 'reference'}.</p>
              </section>

              {detailStaffNotes.length > 0 && (
                <div className="space-y-3">
                  {detailStaffNotes.map((movement) => (
                    <div key={movement.id} className="rounded-[6px] border border-[#E6DDD6] bg-[#F5EFEA] px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-[#5C4640]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-sm text-[#2F140D] break-words whitespace-pre-line">
                            {cleanLedgerText(movement.note)}
                          </p>
                          <p className="mt-1 text-xs text-[#5C4640]">
                            Staff note for {ledgerItemName(movement)}
                            <span aria-hidden="true"> &#183; </span>
                            <span className="tabular-price">
                              {formatOrderDate(movement.createdAt)}, {formatOrderTime(movement.createdAt)} WITA
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <h3 className="text-sm font-medium text-[#2F140D]">
                  {detailHasOrder
                    ? `Items affected by ${detailOrderCode}`
                    : `Items affected by ${ledgerReferenceText(detailMovement)}`}
                </h3>
                <p className="mt-0.5 text-xs text-[#5C4640]">
                  {detailSiblings.length} {detailSiblings.length === 1 ? 'movement' : 'movements'} on this
                  {detailHasOrder ? ' order' : ' reference'}, including rows hidden by the current search or filter.
                </p>
                <table className="mt-3 w-full text-left table-fixed">
                  <caption className="sr-only">Items affected by this {detailHasOrder ? 'order' : 'reference'}</caption>
                  <thead>
                    <tr className="border-b border-[#E6DDD6]">
                      <th scope="col" className="py-2 pr-2 sm:pr-3 text-[13px] font-medium text-[#5C4640]">
                        Item
                      </th>
                      <th scope="col" className="py-2 px-2 sm:px-3 text-[13px] font-medium text-[#5C4640]">
                        Movement
                      </th>
                      <th scope="col" className="py-2 pl-2 sm:pl-3 text-right text-[13px] font-medium text-[#5C4640]">
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD6]">
                    {detailSiblings.map((sibling) => {
                      const isCurrent = sibling.id === detailMovement.id;
                      return (
                        <tr key={sibling.id} className={isCurrent ? 'bg-[#F5EFEA]/60' : undefined}>
                          <td className="py-2.5 pr-2 sm:pr-3 align-middle">
                            <span className="text-sm font-medium text-[#2F140D] break-words">{ledgerItemName(sibling)}</span>
                            {isCurrent && (
                              <span className="mt-1 block w-fit rounded-[6px] border border-[#9B867B] px-1.5 py-0.5 text-xs text-[#5C4640]">
                                This row
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 align-middle text-sm text-[#5C4640] break-words">
                            {formatMovementType(sibling.movementType)}
                          </td>
                          <td className="py-2.5 pl-2 sm:pl-3 align-middle text-right">
                            <ChangeCell
                              onHand={sibling.qtyDeltaOnHand}
                              reserved={sibling.qtyDeltaReserved}
                              unit={sibling.rawMaterialUnit}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={() => setDetailMovementId(null)}
                className={`px-5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
              >
                Close
              </button>
              {detailHasOrder && (
                <Link
                  to={`/admin/orders?order=${encodeURIComponent(detailOrderCode)}`}
                  onClick={() => setDetailMovementId(null)}
                  className={`px-5 inline-flex items-center justify-center ${ADMIN_PRIMARY_BUTTON}`}
                >
                  View order
                </Link>
              )}
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}


