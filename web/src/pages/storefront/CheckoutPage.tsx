import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useStorefront } from '../../context/StorefrontContext';
import { apiFetch } from '../../lib/api';
import { formatRp, saveRecentOrder } from '../../lib/format';
import { ShippingQuoteOption } from '../../types';

const CHECKOUT_DRAFT_KEY = 'la_checkout_draft_v1';

const VALID_DELIVERY_METHODS = [
  'gosend_instant',
  'gosend_sameday',
  'arrange_own_gosend',
  'self_pickup',
] as const;
type DeliveryMethod = (typeof VALID_DELIVERY_METHODS)[number];

const VALID_PAYMENT_METHODS = [
  'qris',
  'va_bca',
  'va_mandiri',
  'ewallet',
] as const;
type PaymentMethod = (typeof VALID_PAYMENT_METHODS)[number];

function localDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function tomorrowDateStr(): string {
  return localDateStr(1);
}

function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

interface CheckoutDraft {
  version: 1;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryAreaId: string;
  deliveryAddress: string;
  deliveryDate: string;
  deliveryTimeSlot: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
}

function loadCheckoutDraft(): CheckoutDraft {
  const fallback: CheckoutDraft = {
    version: 1,
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    deliveryAreaId: 'seminyak',
    deliveryAddress: '',
    deliveryDate: tomorrowDateStr(),
    deliveryTimeSlot: '11:00 to 13:00 WITA',
    deliveryMethod: 'gosend_instant',
    paymentMethod: 'qris',
  };

  try {
    const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return fallback;

    const today = localDateStr(0);
    const savedDate =
      isValidDateStr(obj.deliveryDate) && obj.deliveryDate >= today
        ? obj.deliveryDate
        : tomorrowDateStr();

    const deliveryMethod =
      typeof obj.deliveryMethod === 'string' &&
      (VALID_DELIVERY_METHODS as readonly string[]).includes(obj.deliveryMethod)
        ? (obj.deliveryMethod as DeliveryMethod)
        : fallback.deliveryMethod;

    const paymentMethod =
      typeof obj.paymentMethod === 'string' &&
      (VALID_PAYMENT_METHODS as readonly string[]).includes(obj.paymentMethod)
        ? (obj.paymentMethod as PaymentMethod)
        : fallback.paymentMethod;

    return {
      version: 1,
      customerName: typeof obj.customerName === 'string' ? obj.customerName : '',
      customerPhone: typeof obj.customerPhone === 'string' ? obj.customerPhone : '',
      customerEmail: typeof obj.customerEmail === 'string' ? obj.customerEmail : '',
      deliveryAreaId:
        typeof obj.deliveryAreaId === 'string' && obj.deliveryAreaId.trim()
          ? obj.deliveryAreaId.trim()
          : fallback.deliveryAreaId,
      deliveryAddress: typeof obj.deliveryAddress === 'string' ? obj.deliveryAddress : '',
      deliveryDate: savedDate,
      deliveryTimeSlot:
        typeof obj.deliveryTimeSlot === 'string' && obj.deliveryTimeSlot.trim()
          ? obj.deliveryTimeSlot.trim()
          : fallback.deliveryTimeSlot,
      deliveryMethod,
      paymentMethod,
    };
  } catch {
    return fallback;
  }
}

function cleanText(text: string): string {
  return text
    .replace(/\s*[\u2013\u2014]\s*/g, ' to ')
    .replace(/\s*\u00b7\s*/g, ', ')
    .trim();
}

const DEFAULT_TIME_SLOTS = [
  '09:00 to 11:00 WITA',
  '11:00 to 13:00 WITA',
  '13:00 to 15:00 WITA',
  '15:00 to 17:00 WITA',
];

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

export function CheckoutPage() {
  const { items, subtotalIdr, updateQty, removeItem, clearCart } = useCart();
  const { data, refreshStock } = useStorefront();
  const navigate = useNavigate();

  const [initialDraft] = useState<CheckoutDraft>(() => loadCheckoutDraft());
  const draftClearedRef = useRef(false);

  const [customerName, setCustomerName] = useState(() => initialDraft.customerName);
  const [customerPhone, setCustomerPhone] = useState(() => initialDraft.customerPhone);
  const [customerEmail, setCustomerEmail] = useState(() => initialDraft.customerEmail);
  const [deliveryAreaId, setDeliveryAreaId] = useState(() => initialDraft.deliveryAreaId);
  const [deliveryAddress, setDeliveryAddress] = useState(() => initialDraft.deliveryAddress);
  const [deliveryDate, setDeliveryDate] = useState(() => initialDraft.deliveryDate);
  const [deliveryTimeSlot, setDeliveryTimeSlot] = useState(() => initialDraft.deliveryTimeSlot);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>(
    () => initialDraft.deliveryMethod
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => initialDraft.paymentMethod
  );

  const [quoteOptions, setQuoteOptions] = useState<ShippingQuoteOption[]>([]);
  const [quoteDistance, setQuoteDistance] = useState<number>(6.1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedPickup, setCopiedPickup] = useState(false);

  // Sync delivery area against loaded Bali areas so stale storage never produces an invalid value
  useEffect(() => {
    const areas = data?.baliAreas;
    if (areas && areas.length > 0 && !areas.some((a) => a.id === deliveryAreaId)) {
      const preferred = areas.find((a) => a.id === 'seminyak')?.id || areas[0].id;
      setDeliveryAreaId(preferred);
    }
  }, [data?.baliAreas, deliveryAreaId]);

  // Sync default time slot once bootstrap loads
  useEffect(() => {
    const slots = data?.deliveryTimeSlots;
    if (slots && slots.length > 0 && !slots.includes(deliveryTimeSlot)) {
      const preferred = slots.find((s) => s.includes('11:00')) || slots[0];
      setDeliveryTimeSlot(preferred);
    }
  }, [data?.deliveryTimeSlots, deliveryTimeSlot]);

  // Persist checkout form draft across reloads (stopped once an order succeeds)
  useEffect(() => {
    if (draftClearedRef.current) return;
    try {
      const payload: CheckoutDraft = {
        version: 1,
        customerName,
        customerPhone,
        customerEmail,
        deliveryAreaId,
        deliveryAddress,
        deliveryDate,
        deliveryTimeSlot,
        deliveryMethod,
        paymentMethod,
      };
      localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      /* private mode or storage quota exceeded */
    }
  }, [
    customerName,
    customerPhone,
    customerEmail,
    deliveryAreaId,
    deliveryAddress,
    deliveryDate,
    deliveryTimeSlot,
    deliveryMethod,
    paymentMethod,
  ]);

  useEffect(() => {
    apiFetch<{ distanceKm: number; options: ShippingQuoteOption[] }>('/api/storefront/shipping/quote', {
      method: 'POST',
      body: JSON.stringify({ areaId: deliveryAreaId, isScheduled: true }),
    })
      .then((res) => {
        setQuoteOptions(res.options);
        setQuoteDistance(res.distanceKm);
        const cur = res.options.find((o) => o.method === deliveryMethod);
        if (cur && !cur.available) setDeliveryMethod('gosend_instant');
      })
      .catch(() => {
        /* ignore quote fetch failure */
      });
  }, [deliveryAreaId, deliveryMethod]);

  const activeShipping = quoteOptions.find((o) => o.method === deliveryMethod);
  const deliveryFee = activeShipping?.totalFeeIdr || 0;
  const grandTotal = subtotalIdr + deliveryFee;
  const isPickupOrOwnCourier =
    deliveryMethod === 'self_pickup' || deliveryMethod === 'arrange_own_gosend';

  const pickupAddressText = cleanText(
    data?.store.address ||
      'Jl. Perumahan Gg. Buana Permai No.8 Blok 2A, Padangsambian, Denpasar Barat, Bali 80117'
  );

  const timeSlots = data?.deliveryTimeSlots?.length ? data.deliveryTimeSlots : DEFAULT_TIME_SLOTS;

  function handleCopyPickupAddress() {
    navigator.clipboard
      ?.writeText(`Louis-Aline Chocolatier, ${pickupAddressText} (WhatsApp: 0818-0880-0006)`)
      .then(() => {
        setCopiedPickup(true);
        setTimeout(() => setCopiedPickup(false), 2400);
      });
  }

  function validateForm(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (!customerName.trim()) {
      errs.customerName = 'Please enter your full name.';
    }
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 8) {
      errs.customerPhone = 'Please enter a valid WhatsApp number.';
    }
    if (customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      errs.customerEmail = 'Please enter a valid email address, or leave this blank.';
    }
    if (!deliveryDate) {
      errs.deliveryDate =
        deliveryMethod === 'self_pickup'
          ? 'Please choose a pickup date.'
          : 'Please choose a delivery date.';
    }
    if (
      (deliveryMethod === 'gosend_instant' || deliveryMethod === 'gosend_sameday') &&
      !deliveryAddress.trim()
    ) {
      errs.deliveryAddress = 'Please enter the street address or villa name.';
    }
    return errs;
  }

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (items.length === 0) return;

    const errs = validateForm();
    setFieldErrors(errs);
    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      const idMap: Record<string, string> = {
        customerName: 'c-name',
        customerPhone: 'c-phone',
        customerEmail: 'c-email',
        deliveryDate: 'd-date',
        deliveryAddress: 'd-addr',
      };
      document.getElementById(idMap[firstKey])?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ orderCode: string }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          deliveryMethod,
          deliveryAreaId,
          deliveryAddress: deliveryAddress.trim(),
          deliveryDate,
          deliveryTimeSlot,
          paymentMethod,
          items: items.map((it) => ({
            orderSource: it.orderSource,
            catalogPackageId: it.catalogPackageId,
            boxTemplateId: it.boxTemplateId,
            themeId: it.themeId,
            topperId: it.topperId,
            topperText: it.topperText,
            giftNote: it.giftNote,
            title: it.title,
            qty: it.qty,
            slots: it.slots,
            mendiantSlots: it.mendiantSlots,
            namaSections: it.namaSections,
            selectedOptionId: it.selectedOptionId,
          })),
        }),
      });
      saveRecentOrder(res.orderCode);
      draftClearedRef.current = true;
      try {
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        /* ignore storage errors */
      }
      clearCart();
      await refreshStock();
      navigate(`/pay/${res.orderCode}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? cleanText(err.message)
          : 'We could not reserve your chocolates right now. Please try again.'
      );
      await refreshStock();
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="bg-canvas text-foreground min-h-[70vh] flex items-center">
        <div className="max-w-xl mx-auto px-5 py-20 text-center space-y-6">
          <h1 className="font-display text-[36px] sm:text-[44px] font-medium text-foreground leading-[1.15]">
            Your Bag Is Empty
          </h1>
          <p className="text-[16px] text-muted-foreground leading-[1.6]">
            Browse our handmade pralines, Nama ganache, and mendiants, or build your own gift box with your favourite flavours.
          </p>
          <div className="flex flex-wrap justify-center items-center gap-6 pt-2">
            <Link
              to="/customize"
              className={`min-h-[48px] px-7 rounded-sm bg-primary text-secondary hover:bg-primary-hover text-[15px] font-semibold inline-flex items-center ${focusRing}`}
            >
              Build Your Box
            </Link>
            <Link
              to="/catalog"
              className={`min-h-[44px] text-[15px] font-medium text-foreground underline underline-offset-4 hover:text-gold-rule inline-flex items-center ${focusRing}`}
            >
              Browse All Chocolates
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const totalItemCount = items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="bg-canvas text-foreground min-h-screen">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-10 sm:py-14 space-y-10">
        <header className="space-y-2 border-b border-border pb-8">
          <h1 className="font-display text-[36px] sm:text-[44px] font-medium text-foreground leading-[1.15]">
            Checkout
          </h1>
          <p className="text-[16px] text-muted-foreground">
            Fresh handmade chocolate prepared in Denpasar, Bali for chilled delivery or self-pickup.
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

        <form
          onSubmit={handlePlaceOrder}
          noValidate
          className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start"
        >
          {/* LEFT: 3 Open Numbered Sections */}
          <div className="lg:col-span-7 space-y-12">
            {/* 1. Contact Details */}
            <section className="space-y-6" aria-labelledby="sec-contact">
              <h2
                id="sec-contact"
                className="font-display text-[28px] sm:text-[32px] font-medium text-foreground leading-[1.2]"
              >
                1. Contact Details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label
                    htmlFor="c-name"
                    className="block text-[15px] font-medium text-foreground"
                  >
                    Full Name
                  </label>
                  <input
                    id="c-name"
                    type="text"
                    autoComplete="name"
                    aria-invalid={Boolean(fieldErrors.customerName)}
                    aria-describedby={fieldErrors.customerName ? 'c-name-err' : undefined}
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (fieldErrors.customerName) {
                        setFieldErrors((prev) => ({ ...prev, customerName: '' }));
                      }
                    }}
                    placeholder="Clarissa Tan"
                    className={`w-full min-h-[48px] px-4 rounded-sm bg-card border text-[16px] text-foreground placeholder:text-muted-foreground/60 ${
                      fieldErrors.customerName ? 'border-ribbon' : 'border-border'
                    } ${focusRing}`}
                  />
                  {fieldErrors.customerName && (
                    <p id="c-name-err" className="text-[14px] text-ribbon">
                      {fieldErrors.customerName}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="c-phone"
                    className="block text-[15px] font-medium text-foreground"
                  >
                    WhatsApp Number
                  </label>
                  <input
                    id="c-phone"
                    type="tel"
                    autoComplete="tel"
                    aria-invalid={Boolean(fieldErrors.customerPhone)}
                    aria-describedby={fieldErrors.customerPhone ? 'c-phone-err' : undefined}
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (fieldErrors.customerPhone) {
                        setFieldErrors((prev) => ({ ...prev, customerPhone: '' }));
                      }
                    }}
                    placeholder="0812-3456-7890"
                    className={`w-full min-h-[48px] px-4 rounded-sm bg-card border text-[16px] text-foreground placeholder:text-muted-foreground/60 tabular-price ${
                      fieldErrors.customerPhone ? 'border-ribbon' : 'border-border'
                    } ${focusRing}`}
                  />
                  {fieldErrors.customerPhone && (
                    <p id="c-phone-err" className="text-[14px] text-ribbon">
                      {fieldErrors.customerPhone}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2 max-w-md">
                <label
                  htmlFor="c-email"
                  className="block text-[15px] font-medium text-foreground"
                >
                  Email (Optional)
                </label>
                <input
                  id="c-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.customerEmail)}
                  aria-describedby={fieldErrors.customerEmail ? 'c-email-err' : undefined}
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    if (fieldErrors.customerEmail) {
                      setFieldErrors((prev) => ({ ...prev, customerEmail: '' }));
                    }
                  }}
                  placeholder="name@example.com"
                  className={`w-full min-h-[48px] px-4 rounded-sm bg-card border text-[16px] text-foreground placeholder:text-muted-foreground/60 ${
                    fieldErrors.customerEmail ? 'border-ribbon' : 'border-border'
                  } ${focusRing}`}
                />
                {fieldErrors.customerEmail && (
                  <p id="c-email-err" className="text-[14px] text-ribbon">
                    {fieldErrors.customerEmail}
                  </p>
                )}
              </div>
            </section>

            {/* 2. Bali Delivery */}
            <section
              className="border-t border-border pt-10 space-y-6"
              aria-labelledby="sec-delivery"
            >
              <div className="space-y-1">
                <h2
                  id="sec-delivery"
                  className="font-display text-[28px] sm:text-[32px] font-medium text-foreground leading-[1.2]"
                >
                  2. Bali Delivery
                </h2>
                <p className="text-[15px] text-muted-foreground">
                  Chilled delivery hours: 09:00 to 17:00 WITA from Padangsambian, Denpasar Barat.
                </p>
              </div>

              <div className="space-y-2 max-w-lg">
                <label
                  htmlFor="d-area"
                  className="block text-[15px] font-medium text-foreground"
                >
                  Delivery Area (about {quoteDistance} km from Padangsambian)
                </label>
                <select
                  id="d-area"
                  value={deliveryAreaId}
                  onChange={(e) => setDeliveryAreaId(e.target.value)}
                  className={`w-full min-h-[48px] px-4 rounded-sm bg-card border border-border text-[16px] text-foreground ${focusRing}`}
                >
                  {(data?.baliAreas || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {cleanText(a.name)} ({cleanText(a.regency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label
                    htmlFor="d-date"
                    className="block text-[15px] font-medium text-foreground"
                  >
                    {deliveryMethod === 'self_pickup' ? 'Pickup Day' : 'Delivery Date'}
                  </label>
                  <input
                    id="d-date"
                    type="date"
                    aria-invalid={Boolean(fieldErrors.deliveryDate)}
                    aria-describedby={fieldErrors.deliveryDate ? 'd-date-err' : undefined}
                    value={deliveryDate}
                    onChange={(e) => {
                      setDeliveryDate(e.target.value);
                      if (fieldErrors.deliveryDate) {
                        setFieldErrors((prev) => ({ ...prev, deliveryDate: '' }));
                      }
                    }}
                    className={`w-full min-h-[48px] px-4 rounded-sm bg-card border text-[16px] text-foreground tabular-price ${
                      fieldErrors.deliveryDate ? 'border-ribbon' : 'border-border'
                    } ${focusRing}`}
                  />
                  {fieldErrors.deliveryDate && (
                    <p id="d-date-err" className="text-[14px] text-ribbon">
                      {fieldErrors.deliveryDate}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="d-slot"
                    className="block text-[15px] font-medium text-foreground"
                  >
                    {deliveryMethod === 'self_pickup'
                      ? 'Pickup Time Window'
                      : 'Delivery Time Window'}
                  </label>
                  <select
                    id="d-slot"
                    value={deliveryTimeSlot}
                    onChange={(e) => setDeliveryTimeSlot(e.target.value)}
                    className={`w-full min-h-[48px] px-4 rounded-sm bg-card border border-border text-[16px] text-foreground tabular-price ${focusRing}`}
                  >
                    {timeSlots.map((slot) => (
                      <option key={slot} value={slot}>
                        {cleanText(slot)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Clean Radio Rows with Horizontal Dividers Only */}
              <div className="space-y-2 pt-2">
                <div className="text-[15px] font-medium text-foreground" id="delivery-method-label">
                  Delivery Method
                </div>
                <div
                  role="radiogroup"
                  aria-labelledby="delivery-method-label"
                  className="divide-y divide-border border-y border-border"
                >
                  {quoteOptions.map((opt) => {
                    const selected = deliveryMethod === opt.method;
                    return (
                      <label
                        key={opt.method}
                        className={`flex items-start gap-4 py-4 min-h-[56px] ${
                          opt.available ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <span className="relative inline-flex items-center justify-center w-5 h-5 mt-1 shrink-0">
                          <input
                            type="radio"
                            name="deliveryMethod"
                            value={opt.method}
                            disabled={!opt.available}
                            checked={selected}
                            onChange={() => setDeliveryMethod(opt.method)}
                            className={`peer appearance-none w-5 h-5 rounded-full border border-muted-foreground bg-card checked:border-primary ${focusRing}`}
                          />
                          <span
                            className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-primary opacity-0 peer-checked:opacity-100"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="flex-1 min-w-0 space-y-1">
                          <span className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-[16px] font-semibold text-foreground">
                              {cleanText(opt.label)}
                              {opt.recommended && (
                                <span className="ml-2 text-[13px] font-medium text-ribbon">
                                  (Recommended)
                                </span>
                              )}
                            </span>
                            <span className="tabular-price text-[16px] font-semibold text-foreground">
                              {opt.totalFeeIdr === 0 ? 'Rp 0' : formatRp(opt.totalFeeIdr)}
                            </span>
                          </span>
                          <span className="block text-[15px] text-muted-foreground">
                            {cleanText(opt.subtitle)}
                          </span>
                          {opt.bufferIdr > 0 && (
                            <span className="block text-[14px] text-muted-foreground tabular-price">
                              Distance fare {formatRp(opt.baseFeeIdr)} plus peak-hour buffer{' '}
                              {formatRp(opt.bufferIdr)}
                            </span>
                          )}
                          {opt.advisory && (
                            <span className="block text-[14px] text-ribbon">
                              {cleanText(opt.advisory)}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {!isPickupOrOwnCourier && (
                <div className="space-y-2">
                  <label
                    htmlFor="d-addr"
                    className="block text-[15px] font-medium text-foreground"
                  >
                    Street Address or Villa Name
                  </label>
                  <textarea
                    id="d-addr"
                    rows={3}
                    aria-invalid={Boolean(fieldErrors.deliveryAddress)}
                    aria-describedby={fieldErrors.deliveryAddress ? 'd-addr-err' : undefined}
                    value={deliveryAddress}
                    onChange={(e) => {
                      setDeliveryAddress(e.target.value);
                      if (fieldErrors.deliveryAddress) {
                        setFieldErrors((prev) => ({ ...prev, deliveryAddress: '' }));
                      }
                    }}
                    placeholder="Villa name, street number, and gate instructions"
                    className={`w-full px-4 py-3 rounded-sm bg-card border text-[16px] text-foreground placeholder:text-muted-foreground/60 leading-[1.6] ${
                      fieldErrors.deliveryAddress ? 'border-ribbon' : 'border-border'
                    } ${focusRing}`}
                  />
                  {fieldErrors.deliveryAddress && (
                    <p id="d-addr-err" className="text-[14px] text-ribbon">
                      {fieldErrors.deliveryAddress}
                    </p>
                  )}
                </div>
              )}

              {isPickupOrOwnCourier && (
                <div className="bg-muted border-l-4 border-gold-rule px-5 py-4 space-y-2">
                  <div className="text-[15px] font-semibold text-foreground">
                    Padangsambian Pickup Address
                  </div>
                  <p className="text-[15px] text-foreground leading-[1.6]">{pickupAddressText}</p>
                  <p className="text-[14px] text-muted-foreground tabular-price">
                    Monday to Sunday, 9:00 AM to 5:00 PM. WhatsApp: 0818-0880-0006
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleCopyPickupAddress}
                      className={`min-h-[44px] inline-flex items-center gap-2 text-[15px] font-medium text-foreground underline underline-offset-4 hover:text-gold-rule ${focusRing}`}
                    >
                      {copiedPickup && (
                        <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                      )}
                      {copiedPickup ? 'Address Copied' : 'Copy Address'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 3. Payment Method */}
            <section
              className="border-t border-border pt-10 space-y-5"
              aria-labelledby="sec-payment"
            >
              <h2
                id="sec-payment"
                className="font-display text-[28px] sm:text-[32px] font-medium text-foreground leading-[1.2]"
              >
                3. Payment Method
              </h2>

              <div
                role="radiogroup"
                aria-labelledby="sec-payment"
                className="divide-y divide-border border-y border-border"
              >
                {(
                  [
                    ['qris', 'QRIS', 'Scan with any Indonesian bank or e-wallet app'],
                    ['va_bca', 'BCA Virtual Account', 'Transfer from BCA Mobile, myBCA, or KlikBCA'],
                    ['va_mandiri', 'Mandiri Virtual Account', 'Transfer from Livin by Mandiri or ATM'],
                    ['ewallet', 'GoPay or OVO', 'Pay directly using your e-wallet balance'],
                  ] as const
                ).map(([id, label, desc]) => {
                  const selected = paymentMethod === id;
                  return (
                    <label
                      key={id}
                      className="flex items-start gap-4 py-4 min-h-[56px] cursor-pointer"
                    >
                      <span className="relative inline-flex items-center justify-center w-5 h-5 mt-1 shrink-0">
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={id}
                          checked={selected}
                          onChange={() => setPaymentMethod(id)}
                          className={`peer appearance-none w-5 h-5 rounded-full border border-muted-foreground bg-card checked:border-primary ${focusRing}`}
                        />
                        <span
                          className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-primary opacity-0 peer-checked:opacity-100"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="space-y-0.5">
                        <span className="block text-[16px] font-semibold text-foreground">
                          {label}
                        </span>
                        <span className="block text-[15px] text-muted-foreground">{desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RIGHT: Sticky Soft Stone Order Summary */}
          <aside className="lg:col-span-5" aria-label="Order summary">
            <div className="lg:sticky lg:top-24 bg-muted rounded-md p-6 sm:p-8 space-y-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-4">
                <h2 className="font-display text-[28px] font-medium text-foreground leading-tight">
                  Order Summary
                </h2>
                <span className="tabular-price text-[15px] text-muted-foreground">
                  {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
                </span>
              </div>

              <ul className="divide-y divide-border max-h-[360px] overflow-y-auto pr-1">
                {items.map((it) => (
                  <li key={it.cartId} className="py-4 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[16px] font-semibold text-foreground leading-snug">
                          {cleanText(it.title)}
                        </div>
                        {it.subtitle && (
                          <div className="text-[14px] text-muted-foreground">
                            {cleanText(it.subtitle)}
                          </div>
                        )}
                        {it.giftNote && (
                          <div className="text-[14px] text-ribbon">
                            Gift note: &ldquo;{it.giftNote}&rdquo;
                          </div>
                        )}
                      </div>
                      <div className="tabular-price text-[16px] font-semibold text-foreground shrink-0">
                        {formatRp(it.unitPriceIdr * it.qty)}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 pt-1">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(it.cartId, it.qty - 1)}
                          aria-label={`Decrease quantity of ${it.title}`}
                          className={`min-w-[36px] min-h-[36px] rounded-sm bg-card text-foreground text-[16px] font-medium hover:bg-canvas ${focusRing}`}
                        >
                          -
                        </button>
                        <span className="w-7 text-center tabular-price text-[15px] font-medium text-foreground">
                          {it.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(it.cartId, it.qty + 1)}
                          aria-label={`Increase quantity of ${it.title}`}
                          className={`min-w-[36px] min-h-[36px] rounded-sm bg-card text-foreground text-[16px] font-medium hover:bg-canvas ${focusRing}`}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(it.cartId)}
                        className={`min-h-[36px] text-[14px] text-muted-foreground underline underline-offset-4 hover:text-danger ${focusRing}`}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="border-t border-border pt-4 space-y-2.5 text-[15px]">
                <div className="flex justify-between gap-4 text-muted-foreground">
                  <span>Chocolates Subtotal</span>
                  <span className="tabular-price text-foreground">{formatRp(subtotalIdr)}</span>
                </div>

                {activeShipping && activeShipping.bufferIdr > 0 ? (
                  <>
                    <div className="flex justify-between gap-4 text-muted-foreground">
                      <span>Distance Fare ({quoteDistance} km)</span>
                      <span className="tabular-price text-foreground">
                        {formatRp(activeShipping.baseFeeIdr)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 text-muted-foreground">
                      <span>Peak-Hour Buffer</span>
                      <span className="tabular-price text-foreground">
                        {formatRp(activeShipping.bufferIdr)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between gap-4 text-muted-foreground">
                    <span>
                      {activeShipping ? cleanText(activeShipping.label) : 'Delivery'}
                    </span>
                    <span className="tabular-price text-foreground">
                      {deliveryFee === 0 ? 'Rp 0' : formatRp(deliveryFee)}
                    </span>
                  </div>
                )}

                <div className="border-t border-border pt-3.5 flex items-baseline justify-between gap-4">
                  <span className="text-[16px] font-semibold text-foreground">Total Due</span>
                  <span className="tabular-price text-[24px] font-semibold text-foreground">
                    {formatRp(grandTotal)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`w-full min-h-[48px] px-6 rounded-sm bg-primary text-secondary hover:bg-primary-hover disabled:opacity-60 disabled:cursor-not-allowed text-[15px] font-semibold transition-colors ${focusRing}`}
              >
                {submitting ? 'Reserving your chocolates...' : 'Place Order'}
              </button>

              <p className="text-[14px] text-muted-foreground leading-[1.55]">
                Once you place your order, we reserve your exact chocolates and gift box for 15 minutes while you complete payment.
              </p>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
