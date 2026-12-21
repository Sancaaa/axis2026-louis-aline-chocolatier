import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStorefront } from '../../context/StorefrontContext';
import { useCart } from '../../context/CartContext';
import {
  deliveryMethodLabel,
  formatRp,
  formatShortDate,
  getRecentOrders,
  statusMeta,
} from '../../lib/format';
import { OrderRecord } from '../../types';

const STEPS: Array<{ key: string; label: string }> = [
  { key: 'PENDING', label: 'Order Placed' },
  { key: 'PAID', label: 'Paid' },
  { key: 'PACKING', label: 'Packing' },
  { key: 'READY', label: 'Ready' },
  { key: 'COMPLETED', label: 'Completed' },
];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2';

function cleanCopy(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s*\u2013\s*/g, ' to ')
    .replace(/\s*\u00B7\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function joinNames(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

type OrderItem = OrderRecord['items'][number];

interface ItemReorderEval {
  item: OrderItem;
  isCustomBox: boolean;
  slotArray: Array<string | null>;
  consumedSkus: Record<string, number>;
  canAddDirect: boolean;
  canSwap: boolean;
  soldOut: boolean;
  missingSkuIds: string[];
  missingNames: string[];
}

export function OrderTrackPage() {
  const { orderCode: paramCode } = useParams<{ orderCode?: string }>();
  const { data, boxesById, skusById, refreshStock } = useStorefront();
  const { addItem, cartSkuUsage, openDrawer } = useCart();
  const navigate = useNavigate();

  const [searchInput, setSearchInput] = useState(paramCode || '');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [searched, setSearched] = useState(Boolean(paramCode));
  const [lastQuery, setLastQuery] = useState(paramCode || '');
  const [loading, setLoading] = useState(Boolean(paramCode));
  const [retryingCode, setRetryingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recentOrders = getRecentOrders();

  const whatsappNumber = data?.store.phone || '0818-0880-0006';
  const whatsappHref = `https://wa.me/${data?.store.whatsapp || '6281808800006'}`;

  const runLookup = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    setLastQuery(q);
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>(
        `/api/orders/lookup?q=${encodeURIComponent(q)}`
      );
      setOrders(res.orders || []);
    } catch (err) {
      setOrders([]);
      setError(
        err instanceof Error
          ? cleanCopy(err.message)
          : 'Unable to find orders for that entry.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!paramCode) {
      return;
    }
    setSearchInput(paramCode);
    void runLookup(paramCode);
  }, [paramCode, runLookup]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    void runLookup(q);
  }

  function handlePickRecent(code: string) {
    setSearchInput(code);
    void runLookup(code);
  }

  function evaluateItem(it: OrderItem): ItemReorderEval {
    const isCustomBox = Boolean(
      it.boxTemplateId &&
        (it.orderSource === 'full_custom' ||
          it.orderSource === 'catalog_swapped' ||
          it.designPayload?.slots?.length ||
          (it.slots || []).some(
            (s) => s.skuType === 'art_praline' || s.skuType === 'passion_praline'
          ))
    );

    const slotArray: Array<string | null> = [];
    if (it.designPayload?.slots?.length) {
      it.designPayload.slots.forEach((sid) => slotArray.push(sid || null));
    } else if (isCustomBox && it.slots?.length) {
      it.slots.forEach((s) => {
        if (s.skuType === 'art_praline' || s.skuType === 'passion_praline') {
          for (let i = 0; i < s.qty; i += 1) {
            slotArray.push(s.skuId);
          }
        }
      });
    }

    const consumedSkus: Record<string, number> = {};
    if (it.slots && it.slots.length > 0) {
      it.slots.forEach((s) => {
        consumedSkus[s.skuId] = (consumedSkus[s.skuId] || 0) + s.qty;
      });
    } else {
      if (it.boxTemplateId && boxesById[it.boxTemplateId]) {
        const pkgSku = boxesById[it.boxTemplateId].packagingSkuId;
        consumedSkus[pkgSku] = (consumedSkus[pkgSku] || 0) + 1;
      }
      if (it.topperId && it.topperId !== 'none') {
        const topperSkuId = `topper-${it.topperId}`;
        if (skusById[topperSkuId]) {
          consumedSkus[topperSkuId] = (consumedSkus[topperSkuId] || 0) + 1;
        }
      }
      slotArray.forEach((sid) => {
        if (sid) consumedSkus[sid] = (consumedSkus[sid] || 0) + 1;
      });
    }

    let missingPackaging = false;
    const missingSkuIds: string[] = [];
    const missingNames: string[] = [];

    for (const [skuId, needed] of Object.entries(consumedSkus)) {
      const sku = skusById[skuId];
      if (!sku) continue;
      const rem = sku.available - (cartSkuUsage[skuId] || 0);
      if (rem < needed) {
        if (
          isCustomBox &&
          (sku.skuType === 'art_praline' || sku.skuType === 'passion_praline')
        ) {
          missingSkuIds.push(skuId);
          missingNames.push(cleanCopy(sku.name));
        } else {
          missingPackaging = true;
          missingSkuIds.push(skuId);
          missingNames.push(cleanCopy(sku.name));
        }
      }
    }

    const hasMissing = missingSkuIds.length > 0;
    const canAddDirect = !hasMissing;
    const canSwap = isCustomBox && !missingPackaging && missingSkuIds.length > 0;
    const soldOut = hasMissing && !canSwap;

    return {
      item: it,
      isCustomBox,
      slotArray,
      consumedSkus,
      canAddDirect,
      canSwap,
      soldOut,
      missingSkuIds,
      missingNames,
    };
  }

  function handleOrderAgain(orderItems: ItemReorderEval[]) {
    for (const ev of orderItems) {
      const it = ev.item;
      const orderSource =
        it.orderSource === 'full_custom' ||
        it.orderSource === 'catalog_swapped' ||
        it.orderSource === 'catalog_direct'
          ? it.orderSource
          : ev.isCustomBox
          ? 'full_custom'
          : 'catalog_direct';

      const reorderImage =
        data?.packages.find((p) => p.id === it.catalogPackageId)?.imageUrl ||
        (ev.isCustomBox ? '/assets/Box/art-pralines-10pcs-classic.jpg' : undefined);

      addItem({
        orderSource,
        catalogPackageId: it.catalogPackageId || null,
        boxTemplateId: it.boxTemplateId || null,
        themeId: it.themeId || null,
        topperId: it.topperId || null,
        topperText: it.topperText ? cleanCopy(it.topperText) : null,
        giftNote: it.giftNote ? cleanCopy(it.giftNote) : null,
        title: cleanCopy(it.title),
        subtitle: ev.isCustomBox ? 'Custom assortment' : 'Fixed assortment',
        imageUrl: reorderImage,
        qty: it.qty,
        unitPriceIdr: it.unitPriceIdr,
        slots: ev.slotArray.length > 0 ? ev.slotArray : undefined,
        consumedSkus: ev.consumedSkus,
      });
    }
    openDrawer();
  }

  function handleSwapAndReorder(ev: ItemReorderEval) {
    const it = ev.item;
    try {
      sessionStorage.setItem(
        'la_reorder_draft',
        JSON.stringify({
          boxTemplateId: it.boxTemplateId,
          themeId: it.themeId || 'classic',
          topperId: it.topperId || 'none',
          topperText: cleanCopy(it.topperText),
          giftNote: cleanCopy(it.giftNote),
          slots: ev.slotArray,
          title: cleanCopy(it.title),
          missingSkuIds: ev.missingSkuIds,
        })
      );
    } catch {
      /* ignore storage errors */
    }
    navigate('/customize?reorder=1');
  }

  async function handleRetryPayment(orderCode: string) {
    setRetryingCode(orderCode);
    setError(null);
    try {
      await apiFetch<{ order: OrderRecord }>(`/api/orders/${orderCode}/retry`, {
        method: 'POST',
      });
      await refreshStock();
      navigate(`/pay/${orderCode}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? cleanCopy(err.message)
          : 'Unable to re-reserve stock for this order.'
      );
    } finally {
      setRetryingCode(null);
    }
  }

  return (
    <div className="bg-canvas text-foreground min-h-screen">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-10">
        {/* Heading */}
        <header className="space-y-3">
          <h1 className="font-display text-[36px] sm:text-[44px] font-medium leading-[1.12] text-foreground">
            Track &amp; Reorder
          </h1>
          <p className="text-[16px] sm:text-[17px] leading-[1.6] text-muted-foreground">
            Enter your WhatsApp number or order code to check your order status or order again. No
            account needed.
          </p>
        </header>

        {/* Search Form */}
        <form onSubmit={handleSearch} className="space-y-2.5">
          <label htmlFor="track-lookup-input" className="block text-[15px] font-medium text-foreground">
            WhatsApp number or order code
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="track-lookup-input"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="e.g. 081234567890 or LA-20261218-104"
              className={`flex-1 px-4 py-3 rounded-md bg-card border border-muted-foreground text-[16px] text-foreground placeholder-muted-foreground/70 min-h-[48px] tabular-price ${FOCUS_RING}`}
            />
            <button
              type="submit"
              disabled={loading}
              className={`px-7 py-3 rounded-md bg-primary hover:bg-primary-hover disabled:opacity-60 text-secondary text-[15px] font-semibold min-h-[48px] shrink-0 transition-colors cursor-pointer ${FOCUS_RING}`}
            >
              {loading ? 'Searching...' : 'Find Orders'}
            </button>
          </div>
        </form>

        {/* Recent Local Orders */}
        {recentOrders.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
            <span className="text-muted-foreground">Recent orders on this device:</span>
            {recentOrders.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => handlePickRecent(code)}
                className={`tabular-price font-medium text-foreground underline underline-offset-4 decoration-gold-rule hover:text-ribbon min-h-[44px] inline-flex items-center cursor-pointer rounded-sm ${FOCUS_RING}`}
              >
                {code}
              </button>
            ))}
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div role="alert" className="border-l-4 border-ribbon pl-4 py-1 text-[16px] text-ribbon">
            {error}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="py-10 border-t border-border text-[16px] text-muted-foreground">
            Looking up your orders...
          </div>
        )}

        {/* No Matches */}
        {!loading && searched && !error && orders.length === 0 && (
          <div className="py-10 border-t border-border space-y-3">
            <h2 className="font-display text-[28px] font-medium text-foreground">
              No matching orders found
            </h2>
            <p className="text-[16px] text-muted-foreground">
              We could not find an order matching <span className="font-medium text-foreground">{lastQuery}</span>.
              Please check the spelling of your order code or try your WhatsApp number.
            </p>
          </div>
        )}

        {/* Matching Orders List */}
        {!loading && orders.length > 0 && (
          <div className="border-t border-border divide-y divide-border">
            {orders.map((order) => {
              const meta = statusMeta(order.status);
              const isFailedGroup = ['FAILED', 'EXPIRED', 'CANCELLED'].includes(order.status);
              const currentStepIdx = STEPS.findIndex((s) => s.key === order.status);
              const evals = order.items.map((it) => evaluateItem(it));
              const allReady = evals.length > 0 && evals.every((ev) => ev.canAddDirect);
              const swapItems = evals.filter((ev) => ev.canSwap);
              const primarySwap = swapItems[0] || null;
              const allMissingNames = Array.from(
                new Set(swapItems.flatMap((ev) => ev.missingNames))
              );
              const canShowOrderAgain = allReady && !isFailedGroup;
              const canShowOrderAgainForPast = allReady && isFailedGroup;

              return (
                <article key={order.id} className="py-10 space-y-7">
                  {/* Order Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <h2 className="tabular-price text-[22px] font-semibold text-foreground">
                          {order.orderCode}
                        </h2>
                        <span className="inline-flex items-center gap-2 text-[15px] font-medium text-foreground">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                            aria-hidden="true"
                          />
                          {cleanCopy(meta.label)}
                        </span>
                      </div>
                      <p className="text-[15px] text-muted-foreground">
                        <span className="tabular-price">{formatShortDate(order.createdAt)}</span>
                        {' | '}
                        Delivery Area:{' '}
                        <span className="text-foreground font-medium">
                          {cleanCopy(order.deliveryArea) || 'Bali'}
                        </span>
                      </p>
                      <p className="text-[15px] text-muted-foreground">
                        {cleanCopy(deliveryMethodLabel(order.deliveryMethod))}
                        {order.deliveryDate ? (
                          <>
                            {' on '}
                            <span className="tabular-price">{cleanCopy(order.deliveryDate)}</span>
                          </>
                        ) : null}
                        {order.deliveryTimeSlot ? (
                          <>
                            {', '}
                            <span className="tabular-price">{cleanCopy(order.deliveryTimeSlot)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <span className="block text-[14px] text-muted-foreground">Total</span>
                      <span className="tabular-price text-[22px] font-semibold text-foreground">
                        {formatRp(order.totalIdr)}
                      </span>
                    </div>
                  </div>

                  {/* Milestone Progress Row */}
                  {!isFailedGroup && (
                    <div className="space-y-3" aria-label="Order progress">
                      <div className="grid grid-cols-5 gap-2">
                        {STEPS.map((st, idx) => {
                          const done = currentStepIdx >= 0 && idx < currentStepIdx;
                          const active = idx === currentStepIdx;
                          return (
                            <div key={st.key} className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${
                                    active
                                      ? 'bg-primary ring-2 ring-gold-rule/45'
                                      : done
                                      ? 'bg-gold-rule'
                                      : 'bg-card border border-muted-foreground'
                                  }`}
                                >
                                  {done && (
                                    <Check
                                      className="w-2.5 h-2.5 text-white stroke-[3]"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                                {idx < STEPS.length - 1 && (
                                  <span
                                    className={`h-[2px] flex-1 ${
                                      idx < currentStepIdx ? 'bg-gold-rule' : 'bg-border'
                                    }`}
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <span
                                className={`block text-[13px] sm:text-[14px] leading-tight ${
                                  active
                                    ? 'font-semibold text-foreground'
                                    : done
                                    ? 'font-medium text-foreground'
                                    : 'text-muted-foreground'
                                }`}
                              >
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Failed / Expired / Cancelled Notice */}
                  {isFailedGroup && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-danger pl-4 py-1">
                      <p className="text-[16px] text-muted-foreground">
                        Order {cleanCopy(meta.label).toLowerCase()}. Any reserved chocolates were
                        returned to available stock.
                      </p>
                      <button
                        type="button"
                        disabled={retryingCode === order.orderCode}
                        onClick={() => void handleRetryPayment(order.orderCode)}
                        className={`px-6 py-2.5 rounded-md bg-primary hover:bg-primary-hover disabled:opacity-60 text-secondary text-[15px] font-medium min-h-[48px] shrink-0 cursor-pointer ${FOCUS_RING}`}
                      >
                        {retryingCode === order.orderCode ? 'Checking Stock...' : 'Retry Payment'}
                      </button>
                    </div>
                  )}

                  {/* Itemized Contents */}
                  <div className="space-y-5">
                    {evals.map((ev) => {
                      const it = ev.item;
                      const flavourCounts = new Map<string, number>();
                      if (ev.slotArray.length > 0) {
                        ev.slotArray.forEach((sid) => {
                          if (sid) flavourCounts.set(sid, (flavourCounts.get(sid) || 0) + 1);
                        });
                      } else if (it.slots && it.slots.length > 0) {
                        it.slots.forEach((s) => {
                          if (s.skuType === 'art_praline' || s.skuType === 'passion_praline') {
                            flavourCounts.set(
                              s.skuId,
                              (flavourCounts.get(s.skuId) || 0) + s.qty
                            );
                          }
                        });
                      }
                      const breakdownText = Array.from(flavourCounts.entries())
                        .map(([sid, qty]) => `${qty}x ${cleanCopy(skusById[sid]?.name) || sid}`)
                        .join(', ');

                      return (
                        <div key={it.id} className="space-y-2">
                          <div className="flex items-baseline justify-between gap-4 text-[16px]">
                            <p className="font-medium text-foreground">
                              <span className="tabular-price">{it.qty}x</span> {cleanCopy(it.title)}
                            </p>
                            <span className="tabular-price font-medium text-foreground shrink-0">
                              {formatRp(it.unitPriceIdr * it.qty)}
                            </span>
                          </div>

                          {breakdownText && (
                            <p className="text-[15px] leading-[1.6] text-muted-foreground">
                              Flavours: {breakdownText}
                            </p>
                          )}

                          {it.topperText && (
                            <p className="text-[15px] text-muted-foreground">
                              Topper: &ldquo;{cleanCopy(it.topperText)}&rdquo;
                            </p>
                          )}

                          {it.giftNote && (
                            <blockquote className="mt-2 border-l-2 border-gold-rule pl-4 font-display italic text-[20px] leading-[1.4] text-foreground">
                              &ldquo;{cleanCopy(it.giftNote)}&rdquo;
                            </blockquote>
                          )}

                          {!allReady && ev.canSwap && evals.length > 1 && (
                            <div className="pt-2 space-y-1.5">
                              <p className="text-[15px] text-ribbon">
                                {joinNames(ev.missingNames)}{' '}
                                {ev.missingNames.length === 1 ? 'is' : 'are'} out of stock today.
                              </p>
                              <button
                                type="button"
                                onClick={() => handleSwapAndReorder(ev)}
                                className={`inline-flex items-center justify-center px-5 py-2.5 rounded-md bg-ribbon hover:bg-ribbon-hover text-secondary text-[15px] font-medium min-h-[48px] cursor-pointer ${FOCUS_RING}`}
                              >
                                Swap Flavour &amp; Reorder
                              </button>
                            </div>
                          )}

                          {!allReady && ev.soldOut && (
                            <p className="text-[15px] text-muted-foreground">Currently out of stock</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Subtotal & Delivery Fee */}
                  <div className="pt-4 border-t border-border space-y-1 text-[15px] text-muted-foreground">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="tabular-price text-foreground">
                        {formatRp(order.subtotalIdr)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Delivery Fee</span>
                      <span className="tabular-price text-foreground">
                        {order.deliveryFeeIdr === 0 ? 'Rp 0' : formatRp(order.deliveryFeeIdr)}
                      </span>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
                    {order.status === 'PENDING' && (
                      <Link
                        to={`/pay/${order.orderCode}`}
                        className={`inline-flex items-center justify-center px-6 py-3 rounded-md bg-primary hover:bg-primary-hover text-secondary text-[15px] font-semibold min-h-[48px] ${FOCUS_RING}`}
                      >
                        Complete Payment
                      </Link>
                    )}

                    {(canShowOrderAgain || canShowOrderAgainForPast) && (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => handleOrderAgain(evals)}
                          className={`inline-flex items-center justify-center px-6 py-3 rounded-md bg-primary hover:bg-primary-hover text-secondary text-[15px] font-semibold min-h-[48px] cursor-pointer ${FOCUS_RING}`}
                        >
                          Order Again
                        </button>
                        <p className="text-[15px] text-muted-foreground">
                          All flavours in stock. Adds straight to your bag.
                        </p>
                      </div>
                    )}

                    {!allReady && primarySwap && evals.length === 1 && (
                      <div className="space-y-2">
                        <p className="text-[15px] text-ribbon">
                          {joinNames(allMissingNames)}{' '}
                          {allMissingNames.length === 1 ? 'is' : 'are'} out of stock today.
                        </p>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleSwapAndReorder(primarySwap)}
                            className={`inline-flex items-center justify-center px-6 py-3 rounded-md bg-ribbon hover:bg-ribbon-hover text-secondary text-[15px] font-semibold min-h-[48px] cursor-pointer ${FOCUS_RING}`}
                          >
                            Swap Flavour &amp; Reorder
                          </button>
                          <p className="text-[15px] text-muted-foreground">
                            Opens the box builder with your past box already filled in.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Always-Visible Help Note */}
        <footer className="pt-8 border-t border-border text-[16px] text-muted-foreground">
          Need help finding an order? Message us on WhatsApp at{' '}
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer"
            className={`tabular-price font-medium text-foreground underline underline-offset-4 decoration-gold-rule hover:text-ribbon rounded-sm ${FOCUS_RING}`}
          >
            {whatsappNumber}
          </a>
          .
        </footer>
      </div>
    </div>
  );
}
