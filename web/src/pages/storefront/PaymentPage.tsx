import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { useStorefront } from '../../context/StorefrontContext';
import { deliveryMethodLabel, formatDateTime, formatRp } from '../../lib/format';
import { OrderRecord } from '../../types';

type PaymentTab = 'qris' | 'va_bca' | 'va_mandiri' | 'ewallet';

function cleanText(text: string): string {
  return text
    .replace(/\s*[\u2013\u2014]\s*/g, ' to ')
    .replace(/\s*\u00b7\s*/g, ', ')
    .trim();
}

function paymentMethodLabel(method: string): string {
  switch (method) {
    case 'qris':
      return 'QRIS';
    case 'va_bca':
      return 'BCA Virtual Account';
    case 'va_mandiri':
      return 'Mandiri Virtual Account';
    case 'ewallet':
      return 'GoPay or OVO';
    default:
      return method.toUpperCase();
  }
}

/** Realistic 21x21 Version 1 QR matrix rendered purely with CSS grid (zero SVG tags). */
function QrisCssGrid({ seed }: { seed: string }) {
  const matrix = useMemo(() => {
    const size = 21;
    const grid: boolean[] = new Array(size * size).fill(false);

    const setCell = (r: number, c: number, val: boolean) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        grid[r * size + c] = val;
      }
    };

    const drawFinder = (tr: number, tc: number) => {
      // Quiet separator around 7x7 finder
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          setCell(tr + dr, tc + dc, false);
        }
      }
      for (let dr = 0; dr < 7; dr++) {
        for (let dc = 0; dc < 7; dc++) {
          const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setCell(tr + dr, tc + dc, isOuter || isInner);
        }
      }
    };

    const isReserved = (r: number, c: number) => {
      // Finder + 1px separator zones
      if (r <= 7 && c <= 7) return true;
      if (r <= 7 && c >= size - 8) return true;
      if (r >= size - 8 && c <= 7) return true;
      // Timing patterns
      if (r === 6 || c === 6) return true;
      // Format info / dark module area near finders
      if (r === 8 && c <= 8) return true;
      if (c === 8 && r <= 8) return true;
      if (r === 8 && c >= size - 8) return true;
      if (c === 8 && r >= size - 7) return true;
      return false;
    };

    // Seeded PRNG (FNV-1a hash)
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isReserved(r, c)) continue;
        hash ^= (r + 3) * 37 + (c + 5) * 19;
        hash = Math.imul(hash, 16777619);
        setCell(r, c, (hash >>> 0) % 100 < 51);
      }
    }

    // Timing patterns (row 6 and col 6 alternating)
    for (let i = 8; i < size - 8; i++) {
      setCell(6, i, i % 2 === 0);
      setCell(i, 6, i % 2 === 0);
    }

    // Subtle deterministic format modules
    for (let i = 0; i < 6; i++) {
      setCell(8, i, ((hash >>> i) & 1) === 1);
      setCell(i, 8, ((hash >>> (i + 3)) & 1) === 1);
    }
    setCell(size - 8, 8, true);

    // Draw the three 7x7 finder patterns last so they are always crisp
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    return grid;
  }, [seed]);

  return (
    <div
      className="bg-card p-4 rounded-sm inline-block"
      role="img"
      aria-label="QRIS payment code"
    >
      <div
        className="w-[189px] h-[189px] sm:w-[210px] sm:h-[210px]"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(21, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(21, minmax(0, 1fr))',
        }}
      >
        {matrix.map((dark, idx) => (
          <div
            key={idx}
            style={{ backgroundColor: dark ? 'var(--color-primary)' : 'var(--color-canvas)' }}
          />
        ))}
      </div>
    </div>
  );
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

export function PaymentPage() {
  const { orderCode } = useParams<{ orderCode: string }>();
  const { refreshStock } = useStorefront();

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [activeTab, setActiveTab] = useState<PaymentTab>('qris');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<'paid' | 'cancelled' | 'expired' | 'retry' | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [copied, setCopied] = useState(false);
  const expiredFiredRef = useRef(false);

  useEffect(() => {
    if (!orderCode) return;
    apiFetch<{ order: OrderRecord }>(`/api/orders/${orderCode}`)
      .then((res) => {
        setOrder(res.order);
        const m = res.order.paymentMethod as PaymentTab;
        if (['qris', 'va_bca', 'va_mandiri', 'ewallet'].includes(m)) {
          setActiveTab(m);
        }
        if (res.order.status === 'PENDING') {
          const diff = Math.max(
            0,
            Math.floor((new Date(res.order.expiresAt).getTime() - Date.now()) / 1000)
          );
          setSecondsLeft(diff);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Order not found.'))
      .finally(() => setLoading(false));
  }, [orderCode]);

  useEffect(() => {
    if (!order || order.status !== 'PENDING') return;
    const t = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [order]);

  async function submitOutcome(outcome: 'paid' | 'cancelled' | 'expired') {
    if (!orderCode || processing) return;
    setProcessing(outcome);
    setError(null);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(`/api/orders/${orderCode}/pay`, {
        method: 'POST',
        body: JSON.stringify({ outcome }),
      });
      setOrder(res.order);
      setConfirmingCancel(false);
      await refreshStock();
    } catch (err) {
      setError(err instanceof Error ? cleanText(err.message) : 'Unable to update payment status.');
    } finally {
      setProcessing(null);
    }
  }

  async function handleRetryPayment() {
    if (!orderCode || processing) return;
    setProcessing('retry');
    setError(null);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(`/api/orders/${orderCode}/retry`, {
        method: 'POST',
      });
      expiredFiredRef.current = false;
      setOrder(res.order);
      const diff = Math.max(
        0,
        Math.floor((new Date(res.order.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
      await refreshStock();
    } catch (err) {
      setError(
        err instanceof Error
          ? cleanText(err.message)
          : 'Unable to reserve stock again for this order.'
      );
    } finally {
      setProcessing(null);
    }
  }

  useEffect(() => {
    if (!order || order.status !== 'PENDING') return;
    if (secondsLeft === 0 && !expiredFiredRef.current) {
      expiredFiredRef.current = true;
      void submitOutcome('expired');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, order]);

  if (loading) {
    return (
      <div className="bg-canvas min-h-[70vh] flex items-center justify-center px-5 py-20 text-center">
        <p className="text-[16px] text-muted-foreground">Loading your payment details...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="bg-canvas min-h-[70vh] flex items-center justify-center px-5 py-20">
        <div className="max-w-md w-full text-center space-y-6">
          <h1 className="font-display text-[36px] font-medium text-foreground">
            Order Not Found
          </h1>
          <p className="text-[16px] text-ribbon">{error || 'We could not find this order.'}</p>
          <Link
            to="/catalog"
            className={`min-h-[48px] px-7 rounded-sm bg-primary text-secondary hover:bg-primary-hover text-[15px] font-semibold inline-flex items-center justify-center ${focusRing}`}
          >
            Browse All Chocolates
          </Link>
        </div>
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const codeSuffix = order.orderCode.slice(-4);
  const displayVaNumber =
    activeTab === 'va_mandiri'
      ? `8902 0818 0880 ${codeSuffix}`
      : activeTab === 'ewallet'
        ? `0818 0880 0006`
        : `8800 0818 0880 ${codeSuffix}`;

  function handleCopyNumber() {
    navigator.clipboard?.writeText(displayVaNumber.replace(/\s+/g, '')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    });
  }

  const isConfirmed = ['PAID', 'PACKING', 'READY', 'COMPLETED'].includes(order.status);
  const isReleased = ['FAILED', 'EXPIRED', 'CANCELLED'].includes(order.status);
  const cleanSlot = cleanText(order.deliveryTimeSlot || '');
  const cleanDeliveryLabel = cleanText(deliveryMethodLabel(order.deliveryMethod));

  return (
    <div className="bg-canvas text-foreground min-h-[75vh]">
      <div className="max-w-2xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-10">
        {/* CONFIRMED RECEIPT STATE (ONLY when PAID / PACKING / READY / COMPLETED) */}
        {isConfirmed && (
          <div className="space-y-8">
            <header className="space-y-3 border-b border-border pb-8">
              <div className="inline-flex items-center gap-2 text-[15px] font-medium text-success">
                <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                <span>Payment Confirmed</span>
              </div>
              <h1 className="font-display text-[36px] sm:text-[44px] font-medium text-foreground leading-[1.15]">
                Thank You, {order.customerName}
              </h1>
              <p className="text-[16px] text-muted-foreground leading-[1.6]">
                Your payment for Order{' '}
                <span className="tabular-price text-foreground font-medium">
                  {order.orderCode}
                </span>{' '}
                has been confirmed. Our kitchen in Padangsambian will prepare your box with care.
              </p>
            </header>

            <section className="bg-muted rounded-md p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-4">
                <span className="text-[15px] text-muted-foreground">Amount Paid</span>
                <span className="tabular-price text-[24px] font-semibold text-foreground">
                  {formatRp(order.totalIdr)}
                </span>
              </div>

              <dl className="space-y-3 text-[16px]">
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="text-muted-foreground">Paid At</dt>
                  <dd className="tabular-price text-foreground font-medium">
                    {order.paidAt ? formatDateTime(order.paidAt) : 'Confirmed'}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="text-muted-foreground">Delivery Method</dt>
                  <dd className="text-foreground font-medium">{cleanDeliveryLabel}</dd>
                </div>
                {order.deliveryArea && (
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-muted-foreground">Delivery Area</dt>
                    <dd className="text-foreground font-medium">
                      {cleanText(order.deliveryArea)}
                    </dd>
                  </div>
                )}
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="text-muted-foreground">Scheduled Window</dt>
                  <dd className="tabular-price text-foreground font-medium">
                    {order.deliveryDate}, {cleanSlot}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="flex flex-wrap items-center gap-6">
              <Link
                to={`/orders/${order.orderCode}`}
                className={`min-h-[48px] px-7 rounded-sm bg-primary text-secondary hover:bg-primary-hover text-[15px] font-semibold inline-flex items-center justify-center ${focusRing}`}
              >
                Track Your Order
              </Link>
              <Link
                to="/catalog"
                className={`min-h-[44px] text-[15px] font-medium text-foreground underline underline-offset-4 hover:text-gold-rule inline-flex items-center ${focusRing}`}
              >
                Browse All Chocolates
              </Link>
            </div>
          </div>
        )}

        {/* RELEASED STATE (FAILED / EXPIRED / CANCELLED) */}
        {isReleased && (
          <div className="space-y-8">
            <header className="space-y-3 border-b border-border pb-8">
              <div className="inline-flex items-center gap-2 text-[15px] font-medium text-danger">
                <span className="w-2 h-2 rounded-full bg-danger" aria-hidden="true" />
                <span>
                  {order.status === 'EXPIRED'
                    ? 'Reservation Expired'
                    : order.status === 'FAILED'
                      ? 'Payment Declined'
                      : 'Order Cancelled'}
                </span>
              </div>
              <h1 className="font-display text-[36px] sm:text-[44px] font-medium text-foreground leading-[1.15]">
                Order {order.orderCode}
              </h1>
              <p className="text-[16px] text-muted-foreground leading-[1.6]">
                Your reserved chocolates and gift box have been returned to available stock. If these items are still in stock, you can start a new 15-minute payment window below.
              </p>
            </header>

            {error && (
              <div
                role="alert"
                className="bg-muted border-l-4 border-ribbon px-5 py-4 text-[16px] text-ribbon"
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6">
              <button
                type="button"
                disabled={Boolean(processing)}
                onClick={() => void handleRetryPayment()}
                className={`min-h-[48px] px-7 rounded-sm bg-primary text-secondary hover:bg-primary-hover disabled:opacity-60 text-[15px] font-semibold inline-flex items-center justify-center ${focusRing}`}
              >
                {processing === 'retry' ? 'Checking stock...' : 'Retry Payment'}
              </button>
              <Link
                to={`/orders/${order.orderCode}`}
                className={`min-h-[44px] text-[15px] font-medium text-foreground underline underline-offset-4 hover:text-gold-rule inline-flex items-center ${focusRing}`}
              >
                View Order Status
              </Link>
            </div>
          </div>
        )}

        {/* PENDING PAYMENT STATE */}
        {!isConfirmed && !isReleased && (
          <div className="space-y-8">
            <header className="space-y-3 border-b border-border pb-8">
              <div className="inline-flex items-center gap-2 text-[15px] font-medium text-gold-rule">
                <span className="w-2 h-2 rounded-full bg-gold-rule" aria-hidden="true" />
                <span>Awaiting Payment</span>
              </div>
              <h1 className="font-display text-[36px] sm:text-[44px] font-medium text-foreground leading-[1.15]">
                Order{' '}
                <span className="tabular-price">{order.orderCode}</span>
              </h1>
              <p className="text-[16px] text-muted-foreground tabular-price">
                {mm}:{ss} remaining to keep your stock reserved
              </p>
            </header>

            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[14px] text-muted-foreground">
                  Total Due ({paymentMethodLabel(activeTab)})
                </div>
                <div className="tabular-price text-[32px] font-semibold text-foreground">
                  {formatRp(order.totalIdr)}
                </div>
              </div>
              <div className="text-[15px] text-muted-foreground tabular-price">
                {cleanDeliveryLabel}, {order.deliveryDate}, {cleanSlot}
              </div>
            </div>

            {/* Clean Underline Method Tabs */}
            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border"
              role="tablist"
              aria-label="Payment method instructions"
            >
              {(
                [
                  ['qris', 'QRIS'],
                  ['va_bca', 'BCA Virtual Account'],
                  ['va_mandiri', 'Mandiri Virtual Account'],
                  ['ewallet', 'GoPay or OVO'],
                ] as const
              ).map(([tabId, label]) => {
                const active = activeTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveTab(tabId);
                      setCopied(false);
                    }}
                    className={`min-h-[44px] border-b-2 text-[15px] transition-colors ${focusRing} ${
                      active
                        ? 'border-gold-rule text-foreground font-semibold'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Payment Instructions Surface */}
            <section className="bg-muted rounded-md p-6 sm:p-8 flex flex-col items-center text-center space-y-5">
              {activeTab === 'qris' ? (
                <>
                  <p className="text-[16px] font-medium text-foreground">
                    Scan this QRIS code with any Indonesian banking or e-wallet app.
                  </p>
                  <QrisCssGrid seed={order.orderCode} />
                  <div className="space-y-1">
                    <div className="text-[15px] font-semibold text-foreground">
                      Louis-Aline Chocolatier Bali
                    </div>
                    <div className="tabular-price text-[14px] text-muted-foreground">
                      NMID: ID1026008180880
                    </div>
                  </div>
                </>
              ) : (
                <div className="w-full space-y-4">
                  <div className="text-[15px] text-muted-foreground">
                    {activeTab === 'ewallet'
                      ? 'Send payment to this registered GoPay or OVO number:'
                      : `${paymentMethodLabel(activeTab)} Number`}
                  </div>
                  <div className="tabular-price text-[28px] sm:text-[32px] font-semibold tracking-wider text-foreground select-all">
                    {displayVaNumber}
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={handleCopyNumber}
                      className={`min-h-[44px] px-5 rounded-sm bg-card text-foreground text-[15px] font-medium hover:bg-canvas inline-flex items-center gap-2 ${focusRing}`}
                    >
                      {copied && (
                        <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                      )}
                      {copied ? 'Number Copied' : 'Copy Number'}
                    </button>
                  </div>
                  <div className="text-[15px] text-muted-foreground">
                    Account Name: <span className="text-foreground font-medium">Louis-Aline Chocolatier Bali</span>
                  </div>
                </div>
              )}
            </section>

            {error && (
              <div
                role="alert"
                className="bg-muted border-l-4 border-ribbon px-5 py-4 text-[16px] text-ribbon"
              >
                {error}
              </div>
            )}

            {/* Actions */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-6">
                <button
                  type="button"
                  disabled={Boolean(processing)}
                  onClick={() => void submitOutcome('paid')}
                  className={`min-h-[48px] px-8 rounded-sm bg-primary text-secondary hover:bg-primary-hover disabled:opacity-60 text-[15px] font-semibold transition-colors ${focusRing}`}
                >
                  {processing === 'paid' ? 'Confirming payment...' : 'Confirm Payment'}
                </button>

                {!confirmingCancel && (
                  <button
                    type="button"
                    disabled={Boolean(processing)}
                    onClick={() => setConfirmingCancel(true)}
                    className={`min-h-[44px] text-[15px] font-medium text-muted-foreground underline underline-offset-4 hover:text-danger ${focusRing}`}
                  >
                    Cancel Order
                  </button>
                )}
              </div>

              {confirmingCancel && (
                <div className="bg-muted border-l-4 border-danger px-5 py-4 space-y-3">
                  <p className="text-[16px] text-foreground">
                    Cancel this order and release your reserved chocolates back to available stock?
                  </p>
                  <div className="flex flex-wrap items-center gap-5">
                    <button
                      type="button"
                      disabled={Boolean(processing)}
                      onClick={() => void submitOutcome('cancelled')}
                      className={`min-h-[44px] px-5 rounded-sm bg-danger text-secondary hover:bg-ribbon disabled:opacity-60 text-[15px] font-medium ${focusRing}`}
                    >
                      {processing === 'cancelled' ? 'Cancelling...' : 'Yes, Cancel Order'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(processing)}
                      onClick={() => setConfirmingCancel(false)}
                      className={`min-h-[44px] text-[15px] font-medium text-foreground underline underline-offset-4 ${focusRing}`}
                    >
                      Keep Order
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Order Items Breakdown */}
            <section className="border-t border-border pt-6 space-y-3">
              <h2 className="text-[16px] font-semibold text-foreground">Order Items</h2>
              <ul className="divide-y divide-border">
                {order.items.map((it) => (
                  <li
                    key={it.id}
                    className="py-3 flex items-baseline justify-between gap-4 text-[15px]"
                  >
                    <span className="text-foreground">
                      <span className="tabular-price">{it.qty} x</span> {cleanText(it.title)}
                    </span>
                    <span className="tabular-price text-foreground shrink-0">
                      {formatRp(it.unitPriceIdr * it.qty)}
                    </span>
                  </li>
                ))}
                <li className="py-3 flex items-baseline justify-between gap-4 text-[15px]">
                  <span className="text-muted-foreground">Delivery ({cleanDeliveryLabel})</span>
                  <span className="tabular-price text-foreground shrink-0">
                    {order.deliveryFeeIdr === 0 ? 'Rp 0' : formatRp(order.deliveryFeeIdr)}
                  </span>
                </li>
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
