import { BoxTemplate, SkuItem } from '../types';

/**
 * Cleans text for admin ledger display:
 * - Replaces em dashes (—) with " - "
 * - Replaces en dashes (–) with " to "
 * - Replaces middle dots (·) with ", "
 * - Normalizes delivery method codes (gosend_instant, etc.)
 * - Normalizes defect reason codes (cracked_shell, etc.)
 * - Normalizes multiple spaces and hyphens
 */
export function cleanLedgerText(raw: string): string {
  return raw
    .replace(/\s*\u2014\s*/g, ' - ')
    .replace(/\s*\u2013\s*/g, ' to ')
    .replace(/\s*\u00B7\s*/g, ', ')
    .replace(/\bgosend_instant\b/g, 'GoSend Instant')
    .replace(/\bgosend_sameday\b/g, 'GoSend Same-Day')
    .replace(/\barrange_own_gosend\b/g, 'Arrange Your Own GoSend')
    .replace(/\bself_pickup\b/g, 'Self-Pickup')
    .replace(/\bcracked_shell\b/g, 'Cracked shell')
    .replace(/\bleaked_ganache\b/g, 'Leaked ganache')
    .replace(/\bair_bubble\b/g, 'Air bubble')
    .replace(/([,(]\s*)bloom\b/g, '$1Fat or sugar bloom')
    .replace(/\s+-\s+/g, ' - ')
    .trim();
}

export function formatRp(n: number | undefined | null): string {
  const val = Math.round(Number(n || 0));
  return 'Rp ' + val.toLocaleString('id-ID');
}

export function formatShortDate(iso: string | undefined | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const SLOT_ACCEPTS: Record<string, string[]> = {
  round: ['round', 'pyramid'],
  leaf: ['leaf'],
  heart: ['heart'],
  square: ['square'],
  pyramid: ['pyramid', 'round'],
  cup: ['round', 'pyramid', 'leaf', 'heart', 'square'],
};

export const SLOT_LABEL: Record<string, string> = {
  round: 'round',
  leaf: 'leaf',
  heart: 'heart',
  square: 'square',
  pyramid: 'pyramid',
  cup: 'paper cup',
};

export const PRALINE_SIZE: Record<string, { w: number; h: number }> = {
  round: { w: 120, h: 120 },
  leaf: { w: 88, h: 158 },
  heart: { w: 120, h: 114 },
  square: { w: 110, h: 78 },
  pyramid: { w: 112, h: 112 },
};

const CUP_ROTATIONS: Record<string, number[]> = {
  leaf: [-34, 28, -24, 32, -29, 25],
  heart: [0],
  square: [-14, 11, -9, 13, -7, 8],
  pyramid: [-10, 8, -7, 11, -6, 9],
  round: [-8, 7, -5, 9, -6, 4],
};

/** Subtle artisan tilt for pralines resting inside circular paper cups (especially leaf shapes). */
export function cupPralineRotation(
  flavorId: string,
  shape: string | null | undefined,
  slotIndex: number
): number {
  const pool = CUP_ROTATIONS[shape || 'round'] || CUP_ROTATIONS.round;
  let hash = 0;
  for (let i = 0; i < flavorId.length; i++) {
    hash = (hash * 31 + flavorId.charCodeAt(i)) >>> 0;
  }
  return pool[(slotIndex + hash) % pool.length];
}

export function fitsSlot(slotShape: string, flavor: Pick<SkuItem, 'shape'> | null | undefined): boolean {
  if (!flavor || !flavor.shape) return false;
  return Boolean(SLOT_ACCEPTS[slotShape]?.includes(flavor.shape));
}

export function mirrorIndex(box: BoxTemplate, i: number): number {
  const s = box.slots[i];
  if (!s) return -1;
  if (box.cupGrid) {
    const { cols } = box.cupGrid;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const j = r * cols + (cols - 1 - c);
    return j === i ? -1 : j;
  }
  const tx = box.w - s.x;
  if (Math.abs(tx - s.x) < 2) return -1;
  let best = -1;
  let bestD = 14;
  box.slots.forEach((o, j) => {
    if (j === i || o.shape !== s.shape) return;
    const d = Math.hypot(o.x - tx, o.y - s.y);
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  });
  return best;
}

export function deliveryMethodLabel(method: string): string {
  switch (method) {
    case 'gosend_instant':
      return 'GoSend Instant';
    case 'gosend_sameday':
      return 'GoSend Same-Day';
    case 'arrange_own_gosend':
      return 'Arrange Your Own GoSend';
    case 'self_pickup':
      return 'Self-Pickup (Padangsambian)';
    default:
      return method;
  }
}

export function statusMeta(status: string): { dotClass: string; textClass: string; label: string } {
  switch (status) {
    case 'PAID':
      return { dotClass: 'bg-[#356343]', textClass: 'text-[#356343]', label: 'Paid' };
    case 'PACKING':
      return { dotClass: 'bg-[#335368]', textClass: 'text-[#335368]', label: 'Packing' };
    case 'READY':
      return { dotClass: 'bg-[#335368]', textClass: 'text-[#335368]', label: 'Ready' };
    case 'COMPLETED':
      return { dotClass: 'bg-[#2F140D]', textClass: 'text-[#2F140D]', label: 'Completed' };
    case 'PENDING':
      return { dotClass: 'bg-[#8E5E1E]', textClass: 'text-[#8E5E1E]', label: 'Awaiting Payment' };
    case 'FAILED':
      return { dotClass: 'bg-[#8A2B36]', textClass: 'text-[#8A2B36]', label: 'Declined' };
    case 'EXPIRED':
      return { dotClass: 'bg-[#8A2B36]', textClass: 'text-[#8A2B36]', label: 'Expired' };
    case 'CANCELLED':
      return { dotClass: 'bg-[#8A2B36]', textClass: 'text-[#8A2B36]', label: 'Cancelled' };
    default:
      return { dotClass: 'bg-[#5C4640]', textClass: 'text-[#5C4640]', label: status };
  }
}

export function statusBadgeStyle(_status: string): string {
  return 'bg-[#F5EFEA] text-[#2F140D] border-[#E6DDD6]';
}

const RECENT_ORDERS_KEY = 'la_recent_orders';

export function getRecentOrders(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

export const DEFAULT_WHATSAPP_PHONE = '0818-0880-0006';
export const DEFAULT_WHATSAPP_DIGITS = '6281808800006';

/**
 * Builds a wa.me deep link using store WhatsApp digits and an optional prefilled message.
 */
export function buildWhatsAppHref(
  whatsappDigits?: string | null,
  prefillMessage?: string
): string {
  const digits =
    (whatsappDigits || DEFAULT_WHATSAPP_DIGITS).replace(/\D/g, '') || DEFAULT_WHATSAPP_DIGITS;
  if (!prefillMessage) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(prefillMessage)}`;
}

export function saveRecentOrder(orderCode: string): void {
  try {
    const list = [orderCode, ...getRecentOrders().filter((c) => c !== orderCode)].slice(0, 5);
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(list));
  } catch {
    /* ignore storage errors */
  }
}
