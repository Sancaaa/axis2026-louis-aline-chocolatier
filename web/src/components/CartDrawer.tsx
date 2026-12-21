import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatRp } from '../lib/format';

export function CartDrawer() {
  const { items, totalCount, subtotalIdr, drawerOpen, closeDrawer, updateQty, removeItem } = useCart();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [drawerOpen, closeDrawer]);

  if (!drawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      data-lenis-prevent
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[#2F140D]/45 backdrop-blur-[2px] transition-opacity"
        onClick={closeDrawer}
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 flex flex-col w-full max-w-md h-full bg-[#FAF8F4] text-[#2F140D] shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-border flex items-center justify-between shrink-0 bg-canvas">
          <div>
            <h2 className="font-serif text-[28px] font-semibold leading-tight text-foreground">
              Your Bag
            </h2>
            <p className="text-[14px] text-muted-foreground tabular-price">
              {totalCount} {totalCount === 1 ? 'item' : 'items'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded-md text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
            aria-label="Close shopping bag"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-6">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-14 space-y-5">
              <div className="space-y-2">
                <p className="font-serif text-[28px] font-semibold text-foreground">
                  Your bag is empty
                </p>
                <p className="text-[16px] text-muted-foreground max-w-[280px] leading-relaxed">
                  Browse our chocolate gift boxes or pick your favourite flavours for a custom box.
                </p>
              </div>
              <div className="flex flex-col w-full max-w-[240px] gap-3 pt-2">
                <Link
                  to="/customize"
                  onClick={closeDrawer}
                  className="inline-flex items-center justify-center w-full min-h-[48px] px-5 rounded-md bg-[#2F140D] text-[#FAF8F4] text-[15px] font-semibold hover:bg-[#431E14] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2"
                >
                  Build a Box
                </Link>
                <Link
                  to="/catalog"
                  onClick={closeDrawer}
                  className="inline-flex items-center justify-center w-full min-h-[44px] px-4 text-[15px] font-medium text-foreground underline decoration-gold-rule underline-offset-4 hover:text-ribbon transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
                >
                  Browse All Chocolates
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((it) => {
                const filledSlotsCount =
                  (it.slots?.filter(Boolean).length ?? 0) +
                  (it.mendiantSlots?.filter(Boolean).length ?? 0);
                return (
                  <li key={it.cartId} className="py-5 flex gap-4">
                    {/* Borderless Stone Thumbnail */}
                    <div className="w-20 h-20 shrink-0 rounded-md bg-muted overflow-hidden flex items-center justify-center">
                      {it.imageUrl ? (
                        <img
                          src={it.imageUrl}
                          alt={it.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src="/assets/logo.png"
                          alt=""
                          className="w-16 h-auto object-contain opacity-65 select-none"
                          draggable={false}
                        />
                      )}
                    </div>

                    {/* Item Details */}
                    <div className="flex-1 min-w-0 flex flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-serif text-[20px] font-semibold leading-snug text-foreground">
                          {it.title}
                        </h3>
                        <span className="tabular-price text-[15px] font-semibold text-foreground shrink-0 pt-0.5">
                          {formatRp(it.unitPriceIdr * it.qty)}
                        </span>
                      </div>

                      {it.subtitle && (
                        <p className="text-[14px] text-muted-foreground mt-0.5">{it.subtitle}</p>
                      )}
                      {filledSlotsCount > 0 && (
                        <p className="text-[14px] text-muted-foreground mt-0.5 tabular-price">
                          {filledSlotsCount} chocolates selected
                        </p>
                      )}
                      {it.topperText && (
                        <p className="text-[14px] text-ribbon mt-1">
                          Topper: &ldquo;{it.topperText}&rdquo;
                        </p>
                      )}
                      {it.giftNote && (
                        <p className="font-serif italic text-[16px] text-muted-foreground mt-1.5 line-clamp-2 pl-3 border-l-2 border-gold-rule">
                          &ldquo;{it.giftNote}&rdquo;
                        </p>
                      )}

                      <div className="mt-4 flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQty(it.cartId, it.qty - 1)}
                            className="w-11 h-11 flex items-center justify-center rounded-md bg-muted text-foreground hover:bg-border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
                            aria-label={`Decrease quantity of ${it.title}`}
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="w-9 text-center tabular-price text-[15px] font-semibold text-foreground">
                            {it.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(it.cartId, it.qty + 1)}
                            className="w-11 h-11 flex items-center justify-center rounded-md bg-muted text-foreground hover:bg-border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
                            aria-label={`Increase quantity of ${it.title}`}
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(it.cartId)}
                          className="min-h-[44px] px-2 text-[14px] font-medium text-muted-foreground underline underline-offset-4 hover:text-danger transition-colors cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
                          aria-label={`Remove ${it.title} from bag`}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-border bg-card px-6 py-5 space-y-4 shrink-0">
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[16px] font-medium text-muted-foreground">Subtotal</span>
                <span className="tabular-price text-[20px] font-semibold text-foreground">
                  {formatRp(subtotalIdr)}
                </span>
              </div>
              <p className="text-[14px] text-muted-foreground">
                Chilled Bali delivery or Denpasar pickup is chosen at checkout.
              </p>
            </div>

            <div className="space-y-2">
              <Link
                to="/checkout"
                onClick={closeDrawer}
                className="flex items-center justify-center w-full min-h-[48px] px-5 rounded-md bg-[#2F140D] text-[#FAF8F4] text-[15px] font-semibold hover:bg-[#431E14] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2"
              >
                Proceed to Checkout
              </Link>
              <button
                type="button"
                onClick={closeDrawer}
                className="flex items-center justify-center w-full min-h-[44px] text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
