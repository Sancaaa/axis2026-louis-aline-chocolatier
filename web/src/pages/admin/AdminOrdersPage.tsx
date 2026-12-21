import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Minus,
  Package,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStorefront } from '../../context/StorefrontContext';
import {
  cleanLedgerText,
  deliveryMethodLabel,
  formatDateTime,
  formatRp,
  formatShortDate,
  statusMeta,
} from '../../lib/format';
import { OrderRecord } from '../../types';
import { renderAdminPackingBlueprint } from '../../canvas/previewRenderer';
import { Dialog } from '../../components/ui/overlay';
import {
  ADMIN_INPUT,
  ADMIN_PRIMARY_BUTTON,
  ADMIN_SECONDARY_BUTTON,
  FOCUS_RING,
  UnderlineTabs,
} from '../../components/ui/admin';

type QueueTab = 'ALL' | 'NEEDS_ACTION' | 'PACKING' | 'READY' | 'PENDING' | 'CLOSED';

const QUEUE_TABS: Array<{ id: QueueTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'NEEDS_ACTION', label: 'Needs packing' },
  { id: 'PACKING', label: 'Packing' },
  { id: 'READY', label: 'Ready' },
  { id: 'PENDING', label: 'Awaiting payment' },
  { id: 'CLOSED', label: 'Closed' },
];

const CLOSED_STATUSES = new Set(['COMPLETED', 'FAILED', 'EXPIRED', 'CANCELLED']);

const NEXT_STATUS: Partial<Record<string, { label: string; next: string }>> = {
  PAID: { label: 'Start Packing', next: 'PACKING' },
  PACKING: { label: 'Mark Ready', next: 'READY' },
  READY: { label: 'Complete', next: 'COMPLETED' },
};

const PAGE_SIZE = 10;

/** White panel on the muted canvas: hairline, 10px radius, soft card shadow. */
const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';

/** Actionable orders first; closed history stays at the bottom of the flat queue. */
const STATUS_PRIORITY: Record<string, number> = {
  PAID: 0,
  PACKING: 1,
  READY: 2,
  PENDING: 3,
  COMPLETED: 4,
  FAILED: 5,
  EXPIRED: 6,
  CANCELLED: 7,
};

/** Up to five numbered pages, no ellipsis copy. */
function paginationWindow(current: number, total: number): number[] {
  if (total <= 5) return Array.from({ length: total }, (_, index) => index + 1);
  let start = Math.max(1, current - 2);
  const end = Math.min(total, start + 4);
  start = Math.max(1, end - 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadOrdersCsv(list: OrderRecord[], filename: string) {
  const headers = [
    'Order Code',
    'Customer',
    'Area',
    'Delivery Date',
    'Time Slot',
    'Status',
    'Items',
    'Total IDR',
  ];
  const rows = list.map((order) => {
    const items = order.items
      .map((item) => `${cleanLedgerText(item.title)} x${item.qty}`)
      .join('; ');
    return [
      order.orderCode,
      cleanLedgerText(order.customerName),
      cleanLedgerText(order.deliveryArea || 'Self-Pickup'),
      order.deliveryDate,
      cleanLedgerText(order.deliveryTimeSlot),
      statusMeta(order.status).label,
      cleanLedgerText(items),
      String(order.totalIdr),
    ];
  });
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => csvCell(String(cell))).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** 44px hit-area checkbox used for row and select-all selection. */
function SelectCheckbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate]);
  const marked = checked || indeterminate;
  return (
    <label
      className={`relative w-11 h-11 flex items-center justify-center shrink-0 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        aria-label={label}
        className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
      <span
        aria-hidden="true"
        className={`w-[18px] h-[18px] rounded-[3px] border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#2F140D] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50 ${
          marked ? 'bg-[#2F140D] border-[#2F140D] text-white' : 'bg-white border-[#9B867B]'
        }`}
      >
        {checked ? (
          <Check className="w-3 h-3" aria-hidden="true" />
        ) : indeterminate ? (
          <Minus className="w-3 h-3" aria-hidden="true" />
        ) : null}
      </span>
    </label>
  );
}

function matchesQueueTab(status: string, tab: QueueTab): boolean {
  if (tab === 'ALL') return true;
  if (tab === 'NEEDS_ACTION') return status === 'PAID';
  if (tab === 'CLOSED') return CLOSED_STATUSES.has(status);
  return status === tab;
}

const CUSTOM_PACKING_MODES = new Set(['nama_custom', 'mendiant_custom', 'mix_hamper']);

const NAMA_FLAVOUR_META: Record<string, { label: string; color: string; textColor: string; alcohol?: boolean; nuts?: boolean }> = {
  'raw-dark': { label: 'Raw Dark 70%', color: '#2F140D', textColor: '#F5EFEA' },
  matcha: { label: 'Ceremonial Matcha', color: '#356343', textColor: '#F5EFEA' },
  'salted-caramel': { label: 'Salted Caramel', color: '#9E6E24', textColor: '#F5EFEA' },
  hazelnut: { label: 'Hazelnut Praline', color: '#6B232D', textColor: '#F5EFEA', nuts: true },
  coffee: { label: 'Bali Coffee', color: '#5C4640', textColor: '#F5EFEA' },
  cognac: { label: 'Aged Cognac Reserve', color: '#6B232D', textColor: '#F5EFEA', alcohol: true },
};

function getNamaFlavourMeta(id: string | null | undefined) {
  if (!id) {
    return { label: 'Unassigned', color: '#E6DDD6', textColor: '#2F140D', alcohol: false, nuts: false };
  }
  const known = NAMA_FLAVOUR_META[id];
  if (known) return known;
  const label = id
    .split('-')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
  return { label, color: '#5C4640', textColor: '#F5EFEA', alcohol: false, nuts: false };
}

function getSkuLabel(id: string, skusById: Record<string, { name?: string }>): string {
  const name = skusById[id]?.name;
  if (name) return cleanLedgerText(name);
  return id
    .replace(/^mendiant-/, '')
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function tallySkuIds(
  ids: Array<string | null | undefined>,
  skusById: Record<string, { name?: string }>
) {
  const counts: Record<string, number> = {};
  ids.forEach((id) => {
    if (id) counts[id] = (counts[id] || 0) + 1;
  });
  return Object.entries(counts)
    .map(([id, qty]) => ({ id, name: getSkuLabel(id, skusById), qty }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}

function isPackingItem(
  it: OrderRecord['items'][number],
  boxesById: Record<string, unknown>
): boolean {
  const mode = it.designPayload?.mode;
  if (mode && CUSTOM_PACKING_MODES.has(mode)) return true;
  return Boolean(it.designPayload && it.boxTemplateId && boxesById[it.boxTemplateId]);
}

const ORDER_SOURCE_LABELS: Record<string, string> = {
  catalog_direct: 'Catalog',
  catalog_swapped: 'Swapped',
  full_custom: 'Full Custom',
};

function orderOriginLabel(order: OrderRecord): string {
  const sources = Array.from(new Set(order.items.map((it) => it.orderSource || 'full_custom')));
  if (sources.length === 0) return 'Catalog';
  return sources.map((source) => ORDER_SOURCE_LABELS[source] || 'Full Custom').join(', ');
}

/** Alert strip: dot + plain text on #F5EFEA, no tinted box, no left stripe. */
function AlertStrip({
  children,
  actions,
  className = '',
}: {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={`px-4 py-3 bg-[#F5EFEA] rounded-[6px] flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <p className="text-sm text-[#2F140D] inline-flex items-start gap-2.5">
        <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
        <span>{children}</span>
      </p>
      {actions}
    </div>
  );
}

export function AdminOrdersPage() {
  const { boxesById, skusById, refreshStock } = useStorefront();
  const [searchParams] = useSearchParams();
  const initialOrderParam = searchParams.get('order') || '';
  const autoOpenedRef = useRef(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [filter, setFilter] = useState<QueueTab>('ALL');
  const [query, setQuery] = useState(initialOrderParam);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [blueprintModal, setBlueprintModal] = useState<{
    order: OrderRecord;
    item: OrderRecord['items'][number];
    imgUrl: string | null;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderRecord | null>(null);
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  // Dialog close returns focus via the Dialog primitive; callers that opened
  // from a button already hold focus on it.
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders', { admin: true });
      setOrders(res.orders);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const openBlueprint = useCallback(
    (order: OrderRecord, preferredItemId?: string, triggerElement?: HTMLElement) => {
      const allItems = order.items;
      const packingItems = allItems.filter((it) => isPackingItem(it, boxesById));
      const targetItem =
        (preferredItemId ? allItems.find((it) => it.id === preferredItemId) : null) ||
        packingItems[0] ||
        allItems[0];
      if (!targetItem) return;

      const mode = targetItem.designPayload?.mode;
      let imgUrl: string | null = null;
      if (
        isPackingItem(targetItem, boxesById) &&
        targetItem.designPayload &&
        (!mode || !CUSTOM_PACKING_MODES.has(mode)) &&
        targetItem.boxTemplateId &&
        boxesById[targetItem.boxTemplateId]
      ) {
        const box = boxesById[targetItem.boxTemplateId];
        imgUrl = renderAdminPackingBlueprint(order.orderCode, box, skusById, targetItem.designPayload);
      }
      setUpdateError(null);
      if (triggerElement) modalTriggerRef.current = triggerElement;
      setBlueprintModal({ order, item: targetItem, imgUrl });
    },
    [boxesById, skusById]
  );

  useEffect(() => {
    if (autoOpenedRef.current || !initialOrderParam || orders.length === 0) return;
    const match = orders.find((o) => o.orderCode === initialOrderParam);
    if (!match) return;
    autoOpenedRef.current = true;
    openBlueprint(match);
  }, [initialOrderParam, orders, openBlueprint]);

  async function updateStatus(orderCode: string, status: string) {
    setUpdatingCode(orderCode);
    setUpdateError(null);
    try {
      await apiFetch(`/api/admin/orders/${orderCode}/status`, {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ status }),
      });
      setOrders((prev) => prev.map((o) => (o.orderCode === orderCode ? { ...o, status } : o)));
      setBlueprintModal((prev) =>
        prev && prev.order.orderCode === orderCode ? { ...prev, order: { ...prev.order, status } } : prev
      );
      await Promise.allSettled([loadOrders(), refreshStock()]);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setUpdatingCode(null);
    }
  }

  function requestCancel(order: OrderRecord) {
    setUpdateError(null);
    setBlueprintModal(null);
    setCancelTarget(order);
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    const code = cancelTarget.orderCode;
    await updateStatus(code, 'CANCELLED');
    setCancelTarget(null);
  }

  async function bulkUpdateStatus(codes: string[], status: string) {
    if (codes.length === 0) return;
    setBulkBusy(true);
    setUpdateError(null);
    try {
      for (const code of codes) {
        await apiFetch(`/api/admin/orders/${code}/status`, {
          method: 'PATCH',
          admin: true,
          body: JSON.stringify({ status }),
        });
      }
      setOrders((prev) =>
        prev.map((order) => (codes.includes(order.orderCode) ? { ...order, status } : order))
      );
      setSelected(new Set());
      await Promise.allSettled([loadOrders(), refreshStock()]);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Unable to update selected orders.');
      await Promise.allSettled([loadOrders(), refreshStock()]);
    } finally {
      setBulkBusy(false);
    }
  }

  const q = query.trim().toLowerCase();
  const searched = orders.filter((o) => {
    if (!q) return true;
    return o.orderCode.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q);
  });
  const visible = searched.filter((o) => matchesQueueTab(o.status, filter));

  const counts = {
    all: orders.length,
    needsPacking: orders.filter((o) => o.status === 'PAID').length,
    packing: orders.filter((o) => o.status === 'PACKING').length,
    ready: orders.filter((o) => o.status === 'READY').length,
    pending: orders.filter((o) => o.status === 'PENDING').length,
    closed: orders.filter((o) => CLOSED_STATUSES.has(o.status)).length,
  };

  const tabCount = (tab: QueueTab) =>
    tab === 'ALL'
      ? counts.all
      : tab === 'NEEDS_ACTION'
        ? counts.needsPacking
        : tab === 'PACKING'
          ? counts.packing
          : tab === 'READY'
            ? counts.ready
            : tab === 'PENDING'
              ? counts.pending
              : counts.closed;

  const hasActiveFilter = q.length > 0 || filter !== 'ALL';
  const resetPaging = () => {
    setPage(1);
    setSelected(new Set());
  };
  const clearFilters = () => {
    setQuery('');
    setFilter('ALL');
    resetPaging();
  };

  const sortedVisible = [...visible].sort((a, b) => {
    const pa = STATUS_PRIORITY[a.status] ?? 9;
    const pb = STATUS_PRIORITY[b.status] ?? 9;
    if (pa !== pb) return pa - pb;
    const dateCmp = (a.deliveryDate || '').localeCompare(b.deliveryDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (a.deliveryTimeSlot || '').localeCompare(b.deliveryTimeSlot || '');
  });
  const totalPages = Math.max(1, Math.ceil(sortedVisible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageOrders = sortedVisible.slice(pageStart, pageStart + PAGE_SIZE);
  const pageNumbers = paginationWindow(currentPage, totalPages);
  const resultStart = sortedVisible.length === 0 ? 0 : pageStart + 1;
  const resultEnd = Math.min(pageStart + PAGE_SIZE, sortedVisible.length);

  const selectedOrders = orders.filter((o) => selected.has(o.orderCode));
  const selectedCodes = new Set(selectedOrders.map((o) => o.orderCode));
  const pageAllSelected = pageOrders.length > 0 && pageOrders.every((o) => selectedCodes.has(o.orderCode));
  const pageSomeSelected = pageOrders.some((o) => selectedCodes.has(o.orderCode));
  const selectedStatus =
    selectedOrders.length > 0 && selectedOrders.every((o) => o.status === selectedOrders[0].status)
      ? selectedOrders[0].status
      : null;
  const selectedNext = selectedStatus ? NEXT_STATUS[selectedStatus] || null : null;

  const toggleOrder = (code: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };
  const togglePage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (pageAllSelected) pageOrders.forEach((o) => next.delete(o.orderCode));
      else pageOrders.forEach((o) => next.add(o.orderCode));
      return next;
    });
  };

  // Derived modal details when open
  const modalItems = blueprintModal ? blueprintModal.order.items : [];
  const modalBoxItem = blueprintModal?.item || null;
  const modalIsBlueprint = modalBoxItem ? isPackingItem(modalBoxItem, boxesById) : false;
  const modalBox = modalBoxItem?.boxTemplateId ? boxesById[modalBoxItem.boxTemplateId] : null;
  const modalDesign = modalBoxItem?.designPayload || null;
  const modalMode = !modalIsBlueprint ? 'standard' : modalDesign?.mode || 'praline_box';
  const modalTrayBlueprint = !['standard', 'nama_custom', 'mendiant_custom', 'mix_hamper'].includes(modalMode);

  const modalNamaSections =
    modalMode === 'nama_custom' && Array.isArray(modalDesign?.sections)
      ? modalDesign.sections
      : [];
  const modalNamaSplit =
    modalNamaSections.length || Number(modalDesign?.split || 1);
  const modalNamaRows = modalDesign?.grid === '4x10' ? 4 : 5;
  const modalNamaTotalCubes = modalNamaRows * 10;
  const modalNamaCubesPerSection =
    modalNamaSplit === 5
      ? modalNamaRows * 2
      : modalNamaSplit === 2
        ? modalNamaRows * 5
        : modalNamaTotalCubes;
  const modalNamaHasCognac =
    modalMode === 'nama_custom' &&
    Boolean(modalDesign?.hasCognac || modalNamaSections.includes('cognac'));

  const modalMendiantSlots =
    Array.isArray(modalDesign?.mendiantSlots) ? modalDesign.mendiantSlots : [];
  const modalMendiantTally = tallySkuIds(modalMendiantSlots, skusById);

  const modalTally = (() => {
    if (!modalDesign || !Array.isArray(modalDesign.slots)) return [];
    return tallySkuIds(modalDesign.slots, skusById);
  })();

  const modalAllergens = (() => {
    const nutSet = new Set<string>();
    const alcSet = new Set<string>();

    if (modalMode === 'standard') {
      (modalBoxItem?.slots || []).forEach((slot) => {
        const sku = skusById[slot.skuId];
        if (!sku) return;
        if (sku.nuts) nutSet.add(cleanLedgerText(sku.name));
        if (sku.alcohol) alcSet.add(cleanLedgerText(sku.name));
      });
      return { nuts: Array.from(nutSet), alcohol: Array.from(alcSet) };
    }
    if (!modalDesign) return { nuts: [], alcohol: [] };

    if (modalMode === 'nama_custom') {
      modalNamaSections.forEach((sec) => {
        const meta = getNamaFlavourMeta(sec);
        if (meta.nuts) nutSet.add(meta.label);
        if (meta.alcohol) alcSet.add(meta.label);
      });
      if (modalNamaHasCognac) alcSet.add('Aged Cognac Reserve');
    } else {
      const checkIds: Array<string | null | undefined> = [
        ...(Array.isArray(modalDesign.slots) ? modalDesign.slots : []),
        ...modalMendiantSlots,
      ];
      checkIds.forEach((id) => {
        if (!id) return;
        const sku = skusById[id];
        if (!sku) return;
        if (sku.nuts) nutSet.add(cleanLedgerText(sku.name));
        if (sku.alcohol) alcSet.add(cleanLedgerText(sku.name));
      });
    }
    return { nuts: Array.from(nutSet), alcohol: Array.from(alcSet) };
  })();

  const modalGiftNote = modalBoxItem?.giftNote?.trim() || modalDesign?.message?.trim() || '';
  const modalTopper =
    modalDesign?.topper === 'custom'
      ? modalDesign.topperText?.trim()
      : modalDesign?.topper && modalDesign.topper !== 'none'
        ? modalBoxItem?.topperText || modalDesign.topper
        : '';

  const isPickup = blueprintModal?.order.deliveryMethod === 'self_pickup';

  const compactPrimary = `px-3.5 inline-flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;
  const compactSecondary = `px-4 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;
  const quietLink = `text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] transition-colors rounded-[6px] min-h-[44px] px-1 inline-flex items-center ${FOCUS_RING}`;
  const quietIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS_RING}`;
  const primaryIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] bg-[#2F140D] hover:bg-[#421E14] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS_RING}`;
  const pagerButton = `min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center rounded-[6px] border text-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`;

  const orderStats = [
    { label: 'Total Orders', value: counts.all, dot: 'bg-[#2F140D]' },
    { label: 'Needs Packing', value: counts.needsPacking, dot: 'bg-[#356343]' },
    { label: 'In Packing', value: counts.packing, dot: 'bg-[#335368]' },
    { label: 'Ready for Handoff', value: counts.ready, dot: 'bg-[#335368]' },
  ];

  const renderOrderActions = (o: OrderRecord) => {
    const hasBlueprint = o.items.some((it) => isPackingItem(it, boxesById));
    const action = NEXT_STATUS[o.status];
    const isBusy = updatingCode === o.orderCode;
    const openLabel = hasBlueprint ? 'Packing Sheet' : 'Order Detail';
    const DetailIcon = hasBlueprint ? ClipboardList : FileText;
    const ActionIcon = action
      ? action.next === 'PACKING'
        ? Package
        : action.next === 'READY'
          ? Truck
          : Check
      : null;
    return (
      <>
        <button
          type="button"
          onClick={(e) => openBlueprint(o, undefined, e.currentTarget)}
          className={quietIconButton}
          aria-label={`${openLabel} for ${o.orderCode}`}
          title={openLabel}
        >
          <DetailIcon className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
        {action && ActionIcon && (
          <button
            type="button"
            disabled={isBusy || bulkBusy}
            onClick={() => void updateStatus(o.orderCode, action.next)}
            className={primaryIconButton}
            aria-label={`${action.label} for ${o.orderCode}`}
            title={isBusy ? 'Updating' : action.label}
          >
            {isBusy ? (
              <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
            ) : (
              <ActionIcon className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
        )}
      </>
    );
  };

  return (
    <div className={`space-y-6 ${selectedOrders.length > 0 ? 'pb-28 xl:pb-20' : ''}`}>
      {/* Header */}
      <div className="pb-6 border-b border-[#E6DDD6]">
        <h1 className="font-semibold text-[#2F140D]">Orders</h1>
        <p className="text-sm text-[#5C4640] mt-1">
          Move paid orders into packing and delivery handoff.
        </p>
      </div>

      {/* Section heading + real actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="orders-list-heading" className="text-xl font-semibold text-[#2F140D]">
          All Orders
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className={compactSecondary}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() =>
              downloadOrdersCsv(
                orders,
                `louis-aline-orders-${new Date().toISOString().slice(0, 10)}.csv`
              )
            }
            disabled={orders.length === 0}
            className={compactSecondary}
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export All Orders
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <section aria-label="Order summary" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {orderStats.map((card) => (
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

      {/* Orders panel: tabs, table, footer */}
      <section aria-labelledby="orders-list-heading" className={`${PANEL} overflow-hidden`}>
        <div className="px-4 sm:px-5 pt-2">
          <UnderlineTabs
            label="Order queue"
            value={filter}
            panelId="orders-panel"
            onChange={(next) => {
              setFilter(next);
              resetPaging();
            }}
            options={QUEUE_TABS.map((tab) => ({
              value: tab.id,
              label: (
                <span className="inline-flex items-baseline gap-1.5">
                  {tab.label}
                  <span className="text-xs font-normal tabular-price opacity-80">{tabCount(tab.id)}</span>
                </span>
              ),
            }))}
          />
        </div>

        {loadError && (
          <div className="px-4 sm:px-5 pt-4">
            <AlertStrip
              actions={
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className={quietLink}
                >
                  Try Again
                </button>
              }
            >
              {loadError}{' '}
              {orders.length > 0 && (
                <span className="text-[#5C4640]">Showing the last loaded orders.</span>
              )}
            </AlertStrip>
          </div>
        )}

        {updateError && !blueprintModal && (
          <div className="px-4 sm:px-5 pt-4">
            <AlertStrip
              actions={
                <button type="button" onClick={() => setUpdateError(null)} className={quietLink}>
                  Dismiss
                </button>
              }
            >
              {updateError}
            </AlertStrip>
          </div>
        )}

        <div id="orders-panel" role="tabpanel" aria-label="Orders queue">
          <div className="px-4 sm:px-5 pt-4">
            <div className="w-full sm:w-72">
              <label htmlFor="order-search" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                Search Orders
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="order-search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                    setSelected(new Set());
                  }}
                  placeholder="Order code or customer"
                  className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                />
              </div>
            </div>
          </div>

          {loading && orders.length === 0 ? (
            <div className="py-20 text-center">
              <p role="status" className="text-sm text-[#5C4640]">
                Loading orders
              </p>
            </div>
          ) : loadError && orders.length === 0 ? null : orders.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <h2 className="text-[#2F140D]">No orders yet</h2>
              <p className="text-sm text-[#5C4640] mt-1.5 max-w-[46ch] mx-auto">
                Orders appear here as soon as a customer completes checkout.
              </p>
              <Link
                to="/"
                className={`mt-5 px-5 py-2.5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
              >
                Open Storefront
              </Link>
            </div>
          ) : visible.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <h2 className="text-[#2F140D]">No orders match</h2>
              <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                {q
                  ? `No orders match "${query.trim()}". Adjust the search or status filter to see more orders.`
                  : 'No orders in this queue. Choose another status to see more orders.'}
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`mt-5 px-5 py-2.5 inline-flex items-center justify-center ${ADMIN_SECONDARY_BUTTON}`}
                >
                  {q ? 'Clear search and filters' : 'Show all orders'}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden xl:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <caption className="sr-only">Orders</caption>
                  <thead>
                    <tr className="border-b border-[#E6DDD6]">
                      <th scope="col" className="w-11 pl-5 pr-0 py-3.5">
                        <SelectCheckbox
                          checked={pageAllSelected}
                          indeterminate={pageSomeSelected && !pageAllSelected}
                          onChange={togglePage}
                          label="Select all orders on this page"
                          disabled={bulkBusy}
                        />
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Order
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Customer
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Delivery
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                        Status
                      </th>
                      <th scope="col" className="py-3.5 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                        Total
                      </th>
                      <th scope="col" className="py-3.5 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD6]">
                    {pageOrders.map((o) => {
                      const meta = statusMeta(o.status);
                      const itemCount = o.items.reduce((sum, it) => sum + it.qty, 0);
                      const isSelected = selectedCodes.has(o.orderCode);
                      return (
                        <tr
                          key={o.id}
                          className={`transition-colors ${
                            isSelected ? 'bg-[#F5EFEA]' : 'hover:bg-[#F5EFEA]/50'
                          }`}
                        >
                          <td className="w-11 pl-5 pr-0 py-1 align-middle">
                            <SelectCheckbox
                              checked={isSelected}
                              onChange={() => toggleOrder(o.orderCode)}
                              label={`Select order ${o.orderCode}`}
                              disabled={bulkBusy}
                            />
                          </td>
                          <th scope="row" className="py-3.5 px-3 align-middle font-normal">
                            <div className="font-medium text-[#2F140D] tabular-price whitespace-nowrap">
                              {o.orderCode}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5 whitespace-nowrap">
                              {itemCount} {itemCount === 1 ? 'item' : 'items'}, {orderOriginLabel(o)}
                            </div>
                          </th>
                          <td className="py-3.5 px-3 align-middle">
                            <div className="font-medium text-[#2F140D]">
                              {cleanLedgerText(o.customerName)}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5">
                              {cleanLedgerText(o.deliveryArea || 'Self-Pickup')}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-middle">
                            <div className="text-[#2F140D] tabular-price whitespace-nowrap">
                              {formatShortDate(o.deliveryDate)}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5 tabular-price whitespace-nowrap">
                              {cleanLedgerText(o.deliveryTimeSlot)}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 text-[#2F140D]">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                                aria-hidden="true"
                              />
                              <span>{meta.label}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-3 align-middle text-right font-medium text-[#2F140D] tabular-price whitespace-nowrap">
                            {formatRp(o.totalIdr)}
                          </td>
                          <td className="py-2 pl-3 pr-5 align-middle text-right">
                            <div className="flex items-center justify-end gap-2">
                              {renderOrderActions(o)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Tablet and mobile rows */}
              <ul className="xl:hidden divide-y divide-[#E6DDD6]">
                {pageOrders.map((o) => {
                  const meta = statusMeta(o.status);
                  const itemCount = o.items.reduce((sum, it) => sum + it.qty, 0);
                  const itemsSummary = cleanLedgerText(o.items.map((it) => it.title).join(', '));
                  const isSelected = selectedCodes.has(o.orderCode);
                  return (
                    <li
                      key={o.id}
                      className={`p-4 sm:p-5 transition-colors ${
                        isSelected ? 'bg-[#F5EFEA]' : 'hover:bg-[#F5EFEA]/50'
                      }`}
                    >
                      <div className="flex items-start gap-1 sm:gap-2">
                        <div className="-ml-3 -mt-2 shrink-0">
                          <SelectCheckbox
                            checked={isSelected}
                            onChange={() => toggleOrder(o.orderCode)}
                            label={`Select order ${o.orderCode}`}
                            disabled={bulkBusy}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-[#2F140D] tabular-price">
                                {o.orderCode}
                              </p>
                              <p className="text-xs text-[#5C4640] mt-0.5 line-clamp-1">
                                {itemsSummary}
                                <span className="tabular-price">
                                  {' '}
                                  ({itemCount} {itemCount === 1 ? 'item' : 'items'})
                                </span>
                              </p>
                            </div>
                            <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                              {formatRp(o.totalIdr)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="text-sm font-medium text-[#2F140D]">
                              {cleanLedgerText(o.customerName)}
                            </span>
                            <span className="text-xs text-[#5C4640]">
                              {cleanLedgerText(o.deliveryArea || 'Self-Pickup')}
                            </span>
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#5C4640]">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                                aria-hidden="true"
                              />
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs text-[#5C4640] tabular-price">
                            Delivery {formatShortDate(o.deliveryDate)}, {cleanLedgerText(o.deliveryTimeSlot)}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            {renderOrderActions(o)}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="px-4 sm:px-5 py-4 border-t border-[#E6DDD6] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[#5C4640] tabular-price">
                  Showing {resultStart}-{resultEnd} of {sortedVisible.length}{' '}
                  {sortedVisible.length === 1 ? 'order' : 'orders'}
                </p>
                {totalPages > 1 && (
                  <nav aria-label="Orders pagination" className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPage(currentPage - 1)}
                      disabled={currentPage === 1}
                      className={`${pagerButton} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
                    >
                      Previous
                    </button>
                    {pageNumbers.map((pageNumber) => (
                      <button
                        key={pageNumber}
                        type="button"
                        onClick={() => setPage(pageNumber)}
                        aria-label={`Page ${pageNumber}`}
                        aria-current={pageNumber === currentPage ? 'page' : undefined}
                        className={`${pagerButton} ${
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
                      onClick={() => setPage(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className={`${pagerButton} border-[#E6DDD6] text-[#2F140D] hover:bg-[#F5EFEA]`}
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

      {/* Floating bulk action bar */}
      {selectedOrders.length > 0 && (
        <div
          role="region"
          aria-label="Bulk order actions"
          className="fixed bottom-5 left-4 right-4 z-40 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-auto sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="bg-white border border-[#E6DDD6] rounded-[10px] shadow-overlay px-3 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3">
            <span className="text-sm font-medium text-[#2F140D] tabular-price mr-0.5 sm:mr-1">
              {selectedOrders.length} selected
            </span>
            {selectedNext && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  void bulkUpdateStatus(
                    selectedOrders.map((o) => o.orderCode),
                    selectedNext.next
                  )
                }
                className={compactPrimary}
              >
                {bulkBusy ? 'Updating' : selectedNext.label}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                downloadOrdersCsv(
                  selectedOrders,
                  `louis-aline-orders-selected-${new Date().toISOString().slice(0, 10)}.csv`
                )
              }
              className={quietLink}
              aria-label="Export selected orders"
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              aria-label="Clear selection"
              className={`w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] transition-colors ${FOCUS_RING}`}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Packing Sheet / Order Detail Dialog */}
      <Dialog
        open={Boolean(blueprintModal)}
        onClose={() => setBlueprintModal(null)}
        label={modalIsBlueprint ? 'Packing Sheet' : 'Order Detail'}
        maxWidthClass="max-w-5xl"
        className="flex flex-col overflow-hidden"
      >
        {blueprintModal && (
          <>
            {/* Clean Editorial Dialog Header */}
            <div className="px-6 py-5 border-b border-[#E6DDD6] flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-semibold text-[#2F140D]">
                    {modalIsBlueprint ? 'Packing Sheet' : 'Order Detail'}
                  </h2>
                  <span className="text-lg font-semibold text-[#2F140D] tabular-price">
                    {blueprintModal.order.orderCode}
                  </span>
                  <span className="inline-flex items-center gap-2 text-sm text-[#2F140D]">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${statusMeta(blueprintModal.order.status).dotClass}`}
                    />
                    <span>{statusMeta(blueprintModal.order.status).label}</span>
                  </span>
                </div>
                <p className="text-sm text-[#5C4640]">
                  {blueprintModal.order.customerName}, {blueprintModal.order.customerPhone}, placed{' '}
                  <span className="tabular-price">{formatDateTime(blueprintModal.order.createdAt)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlueprintModal(null)}
                className={`w-11 h-11 -mr-2 flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] shrink-0 transition-colors ${FOCUS_RING}`}
                aria-label={modalIsBlueprint ? 'Close packing sheet' : 'Close order detail'}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {updateError && (
              <AlertStrip
                className="mx-6 mt-4 shrink-0"
                actions={
                  <button
                    type="button"
                    onClick={() => setUpdateError(null)}
                    className={`min-h-[44px] px-3 text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 rounded-[6px] ${FOCUS_RING}`}
                  >
                    Dismiss
                  </button>
                }
              >
                {updateError}
              </AlertStrip>
            )}

            {/* Optional Item Switcher when an order contains multiple items */}
            {modalItems.length > 1 && (
              <div className="px-6 border-b border-[#E6DDD6] flex gap-5 overflow-x-auto no-scrollbar shrink-0 bg-white">
                {modalItems.map((it) => {
                  const active = it.id === modalBoxItem?.id;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => openBlueprint(blueprintModal.order, it.id)}
                      className={`min-h-[44px] py-2.5 inline-flex items-center text-sm whitespace-nowrap border-b-2 transition-colors cursor-pointer ${FOCUS_RING} ${
                        active
                          ? 'border-[#2F140D] text-[#2F140D] font-semibold'
                          : 'border-transparent text-[#5C4640] hover:text-[#2F140D]'
                      }`}
                    >
                      {cleanLedgerText(it.title)}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Body: Soft tray preview well + Clean Pick & Handling column */}
            <div className="flex-1 overflow-auto grid grid-cols-1 lg:grid-cols-12">
              <div
                className={`lg:col-span-7 p-6 sm:p-8 flex flex-col items-center gap-5 lg:border-r lg:border-[#E6DDD6] ${
                  modalTrayBlueprint ? 'bg-[#F5EFEA] justify-center' : 'bg-white justify-start'
                }`}
              >
                {modalMode === 'standard' ? (
                  <div className="w-full max-w-xl space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-semibold text-[#2F140D]">
                        {cleanLedgerText(modalBoxItem?.title || 'Standard Item')}
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        Qty {modalBoxItem?.qty ?? 1}
                      </span>
                    </div>
                    <p className="text-sm text-[#5C4640]">
                      This item has no cavity blueprint. Use the pick list and order summary to pack and hand off.
                    </p>
                    <div className="divide-y divide-[#E6DDD6] text-sm">
                      {(modalBoxItem?.slots || []).map((slot, idx) => (
                        <div
                          key={`${slot.skuId}-${idx}`}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="text-[#2F140D]">{getSkuLabel(slot.skuId, skusById)}</span>
                          <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                            {slot.qty} {slot.qty === 1 ? 'unit' : 'units'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : modalMode === 'nama_custom' ? (
                  <div className="w-full max-w-xl space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-semibold text-[#2F140D]">
                        {cleanLedgerText(modalBoxItem?.title || 'Custom Nama Chocolate')}
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        {modalNamaRows} x 10 grid, {modalNamaTotalCubes} cubes, {modalNamaSplit}{' '}
                        {modalNamaSplit === 1 ? 'section' : 'sections'}
                      </span>
                    </div>

                    {modalNamaHasCognac && (
                      <div
                        role="note"
                        className="text-[#2F140D] text-sm font-medium inline-flex items-start gap-2.5"
                      >
                        <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                        <span>Contains alcohol: Aged Cognac Reserve</span>
                      </div>
                    )}

                    {/* 5 x 10 Visual Cube Section Map */}
                    <div className="space-y-4">
                      <div
                        className="flex gap-2"
                        aria-label={`${modalNamaRows} by 10 Nama chocolate section map`}
                      >
                        {(modalNamaSections.length > 0 ? modalNamaSections : [null]).map((secId, secIdx, arr) => {
                          const meta = getNamaFlavourMeta(secId);
                          const sectionCols = arr.length === 5 ? 2 : arr.length === 2 ? 5 : 10;
                          const cubeCount = sectionCols * modalNamaRows;
                          return (
                            <div
                              key={`${secId || 'empty'}-${secIdx}`}
                              className="flex-1 min-w-0 space-y-1.5"
                              title={`Section ${secIdx + 1}: ${meta.label} (${cubeCount} cubes)`}
                            >
                              <div
                                className="grid gap-1"
                                style={{ gridTemplateColumns: `repeat(${sectionCols}, minmax(0, 1fr))` }}
                              >
                                {Array.from({ length: cubeCount }).map((_, cubeIdx) => (
                                  <div
                                    key={cubeIdx}
                                    className="aspect-square rounded-[2px]"
                                    style={{ backgroundColor: meta.color }}
                                  />
                                ))}
                              </div>
                              <div className="text-[11px] text-[#5C4640] text-center tabular-price truncate">
                                S{secIdx + 1} ({cubeCount})
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="divide-y divide-[#E6DDD6] text-sm">
                        {modalNamaSections.map((secId, idx) => {
                          const meta = getNamaFlavourMeta(secId);
                          return (
                            <div
                              key={`${secId || 'empty'}-${idx}`}
                              className="py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="text-xs font-medium text-[#5C4640] tabular-price w-16 shrink-0">
                                  Section {idx + 1}
                                </span>
                                <span
                                  className="w-3.5 h-3.5 rounded-[2px] shrink-0"
                                  style={{ backgroundColor: meta.color }}
                                  aria-hidden="true"
                                />
                                <span className="font-medium text-[#2F140D] truncate">
                                  {meta.label}
                                </span>
                              </div>
                              <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                                {modalNamaCubesPerSection} cubes
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : modalMode === 'mendiant_custom' ? (
                  <div className="w-full max-w-xl space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-semibold text-[#2F140D]">
                        {cleanLedgerText(modalBoxItem?.title || 'Custom Mendiants Box')}
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        2 x 5 coin tray, 10 coins
                      </span>
                    </div>

                    <div>
                      <div
                        className="grid grid-cols-2 sm:grid-cols-5 gap-3"
                        aria-label="2 by 5 mendiant coin slot layout"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const skuId = modalMendiantSlots[idx] || '';
                          const sku = skuId ? skusById[skuId] : null;
                          const label = skuId ? getSkuLabel(skuId, skusById) : 'Empty';
                          const slotNum = String(idx + 1).padStart(2, '0');
                          return (
                            <div
                              key={idx}
                              className="flex flex-col items-center text-center gap-2 p-2.5 rounded-[6px] bg-[#F5EFEA]"
                            >
                              <div className="relative w-12 h-12 rounded-full bg-[#2F140D] overflow-hidden flex items-center justify-center shrink-0">
                                {sku?.imageUrl ? (
                                  <img
                                    src={sku.imageUrl}
                                    alt={label}
                                    width={48}
                                    height={48}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-xs font-semibold text-[#F5EFEA] tabular-price">
                                    {slotNum}
                                  </span>
                                )}
                              </div>
                              <div className="space-y-0.5 min-w-0 w-full">
                                <div className="text-[11px] font-semibold text-[#5C4640] tabular-price">
                                  {slotNum}
                                </div>
                                <div className="text-xs text-[#2F140D] leading-snug line-clamp-2">
                                  {label}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : modalMode === 'mix_hamper' ? (
                  <div className="w-full max-w-2xl space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-semibold text-[#2F140D]">
                        {cleanLedgerText(modalBoxItem?.title || 'Mixed Pralines & Mendiants Hamper')}
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        16 pralines, 8 mendiant coins
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3 sm:divide-x sm:divide-[#E6DDD6]">
                        {[
                          { label: 'Pralines (01 to 08)', start: 0, kind: 'praline' as const },
                          { label: 'Pralines (09 to 16)', start: 8, kind: 'praline' as const },
                          { label: 'Coins (17 to 24)', start: 16, kind: 'coin' as const },
                        ].map((section, sIdx) => (
                          <div
                            key={section.label}
                            className={`space-y-2.5 ${sIdx > 0 ? 'sm:pl-3' : ''}`}
                          >
                            <div className="text-xs font-medium text-[#5C4640] tabular-price">
                              {section.label}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {Array.from({ length: 8 }).map((_, offset) => {
                                const slotNum = String(section.start + offset + 1).padStart(2, '0');
                                if (section.kind === 'praline') {
                                  const skuId = modalDesign?.slots?.[section.start + offset] || '';
                                  const sku = skuId ? skusById[skuId] : null;
                                  const name = skuId ? getSkuLabel(skuId, skusById) : 'Empty';
                                  return (
                                    <div
                                      key={slotNum}
                                      title={`#${slotNum} ${name}`}
                                      className="p-2 rounded-[6px] bg-[#F5EFEA] flex flex-col items-center text-center gap-1"
                                    >
                                      <span className="w-8 h-8 rounded-full bg-[#2F140D] text-[#F5EFEA] text-[11px] font-semibold flex items-center justify-center overflow-hidden tabular-price">
                                        {sku?.imageUrl ? (
                                          <img
                                            src={sku.imageUrl}
                                            alt={name}
                                            width={48}
                                            height={48}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          slotNum
                                        )}
                                      </span>
                                      <span className="text-[11px] text-[#2F140D] leading-tight line-clamp-1 w-full">
                                        {name}
                                      </span>
                                    </div>
                                  );
                                }
                                const coinId =
                                  modalMendiantSlots.length === 8
                                    ? modalMendiantSlots[offset] || ''
                                    : '';
                                const coinSku = coinId ? skusById[coinId] : null;
                                const coinName =
                                  modalMendiantSlots.length === 8 && coinId
                                    ? getSkuLabel(coinId, skusById)
                                    : 'Assorted Coin';
                                return (
                                  <div
                                    key={slotNum}
                                    title={`#${slotNum} ${coinName}`}
                                    className="p-2 rounded-[6px] bg-[#F5EFEA] flex flex-col items-center text-center gap-1"
                                  >
                                    <span className="w-8 h-8 rounded-full bg-[#6B232D] text-[#F5EFEA] text-[11px] font-semibold flex items-center justify-center overflow-hidden tabular-price">
                                      {coinSku?.imageUrl ? (
                                        <img
                                          src={coinSku.imageUrl}
                                          alt={coinName}
                                          width={48}
                                          height={48}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        slotNum
                                      )}
                                    </span>
                                    <span className="text-[11px] text-[#2F140D] leading-tight line-clamp-1 w-full">
                                      {coinName}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-[#5C4640] tabular-price pt-2 border-t border-[#E6DDD6]">
                        Tray layout: 2 x 4 | 2 x 4 | 2 x 4 (24 spaces total)
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {blueprintModal.imgUrl && (
                      <img
                        src={blueprintModal.imgUrl}
                        alt={`Box cavity layout for ${blueprintModal.order.orderCode}`}
                        width={800}
                        height={800}
                        className="max-w-full max-h-[58vh] object-contain rounded-[6px]"
                      />
                    )}
                    {modalBox && (
                      <p className="text-sm text-[#5C4640] tabular-price">
                        {modalBox.name}, {modalBox.slots.length} spaces
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="lg:col-span-5 bg-white p-6 space-y-6 overflow-y-auto">
                {/* Chiller Pick List (varies cleanly by mode) */}
                {modalMode === 'standard' && modalBoxItem && (
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                      <h3 className="font-semibold text-[#2F140D]">
                        Pick List
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        {(modalBoxItem.slots || []).reduce((sum, slot) => sum + slot.qty, 0)} units
                      </span>
                    </div>
                    <ul className="divide-y divide-[#E6DDD6] text-sm">
                      {(modalBoxItem.slots || []).map((slot, idx) => (
                        <li
                          key={`${slot.skuId}-${idx}`}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <span className="text-[#2F140D] truncate">
                            {getSkuLabel(slot.skuId, skusById)}
                          </span>
                          <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                            {slot.qty}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {modalMode === 'nama_custom' && modalNamaSections.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                      <h3 className="font-semibold text-[#2F140D]">
                        Nama Tray Pick List
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        {modalNamaTotalCubes} cubes
                      </span>
                    </div>
                    <ul className="divide-y divide-[#E6DDD6] text-sm">
                      {modalNamaSections.map((secId, idx) => {
                        const meta = getNamaFlavourMeta(secId);
                        return (
                          <li
                            key={`${secId || 'sec'}-${idx}`}
                            className="py-2 flex items-center justify-between gap-3"
                          >
                            <span className="text-[#2F140D] truncate">
                              Section {idx + 1}: {meta.label}
                            </span>
                            <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                              {modalNamaCubesPerSection} cubes
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {modalMode === 'mendiant_custom' && modalMendiantTally.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                      <h3 className="font-semibold text-[#2F140D]">
                        Mendiant Coins Pick List
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        {modalMendiantSlots.filter(Boolean).length} of 10 coins
                      </span>
                    </div>
                    <ul className="divide-y divide-[#E6DDD6] text-sm">
                      {modalMendiantTally.map((item) => (
                        <li key={item.id} className="py-2 flex items-center justify-between gap-3">
                          <span className="text-[#2F140D] truncate">{item.name}</span>
                          <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                            {item.qty}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {modalMode === 'mix_hamper' && (
                  <>
                    <section className="space-y-3">
                      <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                        <h3 className="font-semibold text-[#2F140D]">
                          Pralines Pick List
                        </h3>
                        <span className="text-sm text-[#5C4640] tabular-price">
                          {modalDesign?.slots?.filter(Boolean).length || 0} of 16 pcs
                        </span>
                      </div>
                      <ul className="divide-y divide-[#E6DDD6] text-sm">
                        {modalTally.map((item) => (
                          <li key={item.id} className="py-2 flex items-center justify-between gap-3">
                            <span className="text-[#2F140D] truncate">{item.name}</span>
                            <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                              {item.qty} pcs
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>

                    <section className="space-y-3">
                      <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                        <h3 className="font-semibold text-[#2F140D]">
                          Mendiant Coins Pick List
                        </h3>
                        <span className="text-sm text-[#5C4640] tabular-price">8 pcs</span>
                      </div>
                      <ul className="divide-y divide-[#E6DDD6] text-sm">
                        {modalMendiantTally.length > 0 ? (
                          modalMendiantTally.map((item) => (
                            <li key={item.id} className="py-2 flex items-center justify-between gap-3">
                              <span className="text-[#2F140D] truncate">{item.name}</span>
                              <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                                {item.qty}
                              </span>
                            </li>
                          ))
                        ) : (
                          <li className="py-2 flex items-center justify-between gap-3">
                            <span className="text-[#2F140D]">Assorted Mendiant Coins</span>
                            <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                              8
                            </span>
                          </li>
                        )}
                      </ul>
                    </section>
                  </>
                )}

                {modalMode === 'praline_box' && modalTally.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between pb-2 border-b border-[#E6DDD6]">
                      <h3 className="font-semibold text-[#2F140D]">
                        Chiller Pick List
                      </h3>
                      <span className="text-sm text-[#5C4640] tabular-price">
                        {modalDesign?.slots?.filter(Boolean).length || 0} of {modalDesign?.slots?.length || 0} pcs
                      </span>
                    </div>
                    <ul className="divide-y divide-[#E6DDD6] text-sm">
                      {modalTally.map((item) => (
                        <li key={item.id} className="py-2 flex items-center justify-between gap-3">
                          <span className="text-[#2F140D] truncate">{item.name}</span>
                          <span className="font-semibold text-[#2F140D] tabular-price whitespace-nowrap shrink-0">
                            {item.qty} pcs
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Allergen & Handling */}
                <section className="space-y-2.5 text-sm pt-5 border-t border-[#E6DDD6]">
                  <h3 className="text-[15px] font-semibold text-[#2F140D]">Allergen &amp; Handling</h3>
                  {modalAllergens.nuts.length > 0 && (
                    <p className="text-[#2F140D]">
                      <span className="font-medium">Contains nuts:</span> {modalAllergens.nuts.join(', ')}.
                    </p>
                  )}
                  {modalAllergens.alcohol.length > 0 && (
                    <p className="text-[#2F140D]">
                      <span className="font-medium">Contains alcohol:</span> {modalAllergens.alcohol.join(', ')}.
                    </p>
                  )}
                  {modalAllergens.nuts.length === 0 && modalAllergens.alcohol.length === 0 && (
                    <p className="text-[#5C4640]">No nuts or alcohol in this box.</p>
                  )}
                  <p className="text-[#5C4640] pt-2 border-t border-[#E6DDD6]">
                    {isPickup
                      ? 'Self-pickup in Padangsambian. Keep chilled until customer arrival.'
                      : 'Chilled GoSend delivery: pack with a gel ice pack inside the insulated pouch before handoff.'}
                  </p>
                </section>

                {/* Topper & Gift Card Note */}
                {(modalTopper || modalGiftNote) && (
                  <section className="space-y-2 pt-2 border-t border-[#E6DDD6]">
                    <h3 className="text-sm font-semibold text-[#2F140D]">Topper &amp; Gift Card Note</h3>
                    {modalTopper && (
                      <p className="text-sm text-[#5C4640]">
                        Topper: <span className="text-[#2F140D] font-medium">{modalTopper}</span>
                      </p>
                    )}
                    {modalGiftNote && (
                      <blockquote className="text-xl leading-relaxed text-[#2F140D] pt-1">
                        &ldquo;{modalGiftNote}&rdquo;
                      </blockquote>
                    )}
                  </section>
                )}

                {/* Delivery & Order Summary */}
                <section className="space-y-2 pt-4 border-t border-[#E6DDD6] text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5C4640]">Order Origin</span>
                    <span className="text-[#2F140D] text-right">
                      {orderOriginLabel(blueprintModal.order)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5C4640]">Delivery</span>
                    <span className="text-[#2F140D] text-right">
                      {deliveryMethodLabel(blueprintModal.order.deliveryMethod)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5C4640]">Schedule</span>
                    <span className="text-[#2F140D] tabular-price text-right">
                      {blueprintModal.order.deliveryDate}, {cleanLedgerText(blueprintModal.order.deliveryTimeSlot)}
                    </span>
                  </div>
                  {blueprintModal.order.deliveryArea && (
                    <div className="flex justify-between gap-3">
                      <span className="text-[#5C4640]">Area</span>
                      <span className="text-[#2F140D] text-right">
                        {cleanLedgerText(blueprintModal.order.deliveryArea)}
                        {blueprintModal.order.deliveryDistanceKm
                          ? ` (${blueprintModal.order.deliveryDistanceKm} km)`
                          : ''}
                      </span>
                    </div>
                  )}
                  {modalBoxItem && (
                    <div className="flex justify-between gap-3">
                      <span className="text-[#5C4640]">Unit Cost (snapshot)</span>
                      <span className="text-[#2F140D] tabular-price text-right">
                        {formatRp(modalBoxItem.unitCostAtSaleIdr)}
                        {modalBoxItem.qty > 1 ? ` x ${modalBoxItem.qty}` : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5C4640]">Total COGS</span>
                    <span className="text-[#2F140D] tabular-price text-right">
                      {formatRp(blueprintModal.order.totalCogsIdr)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 pt-2 border-t border-[#E6DDD6]">
                    <span className="text-[#5C4640]">Order Total</span>
                    <span className="font-semibold text-[#2F140D] tabular-price">
                      {formatRp(blueprintModal.order.totalIdr)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5C4640]">Gross Profit</span>
                    <span className="font-semibold text-[#2F140D] tabular-price">
                      {formatRp(blueprintModal.order.grossProfitIdr || 0)} ({blueprintModal.order.grossMarginPct}%)
                    </span>
                  </div>
                  {blueprintModal.order.deliveryLat && blueprintModal.order.deliveryLng && (
                    <a
                      href={`https://maps.google.com/?q=${blueprintModal.order.deliveryLat},${blueprintModal.order.deliveryLng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 pt-2 min-h-[44px] text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" /> Open Delivery Location{' '}
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </section>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-[#E6DDD6] bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap gap-3">
                {blueprintModal.order.status === 'PAID' && (
                  <button
                    type="button"
                    disabled={updatingCode === blueprintModal.order.orderCode}
                    onClick={() => void updateStatus(blueprintModal.order.orderCode, 'PACKING')}
                    className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 cursor-pointer ${ADMIN_PRIMARY_BUTTON}`}
                  >
                    Start Packing
                  </button>
                )}
                {blueprintModal.order.status === 'PACKING' && (
                  <button
                    type="button"
                    disabled={updatingCode === blueprintModal.order.orderCode}
                    onClick={() => void updateStatus(blueprintModal.order.orderCode, 'READY')}
                    className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 cursor-pointer ${ADMIN_PRIMARY_BUTTON}`}
                  >
                    Mark Ready
                  </button>
                )}
                {blueprintModal.order.status === 'READY' && (
                  <button
                    type="button"
                    disabled={updatingCode === blueprintModal.order.orderCode}
                    onClick={() => void updateStatus(blueprintModal.order.orderCode, 'COMPLETED')}
                    className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 cursor-pointer ${ADMIN_PRIMARY_BUTTON}`}
                  >
                    Complete
                  </button>
                )}
                {['PENDING', 'PAID'].includes(blueprintModal.order.status) && (
                  <button
                    type="button"
                    disabled={updatingCode === blueprintModal.order.orderCode}
                    onClick={() => requestCancel(blueprintModal.order)}
                    className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 cursor-pointer ${ADMIN_SECONDARY_BUTTON}`}
                  >
                    Cancel Order
                  </button>
                )}
              </div>

              {blueprintModal.imgUrl && (
                <a
                  href={blueprintModal.imgUrl}
                  download={`packing-sheet-${blueprintModal.order.orderCode}.png`}
                  className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 ${ADMIN_PRIMARY_BUTTON}`}
                >
                  <Download className="w-4 h-4" aria-hidden="true" /> Download Packing Sheet
                </a>
              )}
            </div>
          </>
        )}
      </Dialog>

      {/* Cancel confirmation dialog (replaces native confirm) */}
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelTarget || updatingCode !== cancelTarget.orderCode) setCancelTarget(null);
        }}
        label="Cancel order"
        maxWidthClass="max-w-md"
      >
        {cancelTarget && (
          <div className="p-6 space-y-5">
            <div className="space-y-1.5">
              <p
                role="heading"
                aria-level={2}
                className="text-lg font-semibold text-[#2F140D]"
              >
                Cancel order {cancelTarget.orderCode}?
              </p>
              <p className="text-sm text-[#5C4640]">
                This releases its stock reservation and marks the order cancelled for{' '}
                {cleanLedgerText(cancelTarget.customerName)}. The customer will need to place a new order.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={updatingCode === cancelTarget.orderCode}
                onClick={() => setCancelTarget(null)}
                className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 ${ADMIN_SECONDARY_BUTTON}`}
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={updatingCode === cancelTarget.orderCode}
                onClick={() => void confirmCancel()}
                className={`px-5 py-2.5 inline-flex items-center justify-center disabled:opacity-50 ${ADMIN_PRIMARY_BUTTON}`}
              >
                {updatingCode === cancelTarget.orderCode ? 'Cancelling' : 'Cancel Order'}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
