import React, { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusable(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null
  );
}

/**
 * Shared overlay behaviour (DESIGN.md §5, §6.G):
 * white surface, --shadow-overlay, bg-[#2F140D]/45 backdrop, 220ms enter,
 * Escape closes, backdrop click closes, Tab is trapped and focus returns to the trigger.
 */
export function useOverlayBehavior(
  open: boolean,
  onClose: () => void,
  containerRef: React.RefObject<HTMLElement | null>,
  initialFocusRef?: React.RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const target = initialFocusRef?.current ?? getFocusable(containerRef.current)[0];
      target?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = getFocusable(containerRef.current);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const container = containerRef.current;
      if (!container || !(e.target instanceof Node) || container.contains(e.target)) return;
      // Portalled popovers opened from inside the dialog (Select listbox, DatePicker calendar)
      // live under body, not under the dialog surface. Keep focus there and let them interact.
      const target = e.target instanceof Element ? e.target : e.target.parentElement;
      if (target?.closest('[data-radix-popper-content-wrapper]')) return;
      getFocusable(container)[0]?.focus();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      document.documentElement.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [open, containerRef, initialFocusRef]);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  /** Width utility, e.g. "max-w-md", "max-w-2xl", "max-w-5xl". */
  maxWidthClass?: string;
  /** Optional class for the dialog surface (padding, overflow). */
  className?: string;
}

/** shadcn-style Dialog: white surface, --shadow-overlay, #E6DDD6 hairlines, --shadow-overlay only. */
export function Dialog({
  open,
  onClose,
  label,
  children,
  maxWidthClass = 'max-w-2xl',
  className = '',
}: DialogProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  useOverlayBehavior(open, onClose, surfaceRef);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#2F140D]/45 overlay-fade"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={surfaceRef}
        className={`bg-white rounded-[6px] shadow-[0_12px_32px_rgba(47,20,13,0.14)] max-h-[92vh] overflow-y-auto dialog-in ${maxWidthClass} w-full ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  /** Width utility for the sheet panel, e.g. "w-60" or "w-[300px]". */
  panelClassName?: string;
}

/** shadcn-style Sheet: left-side drawer used by the admin mobile navigation. */
export function Sheet({
  open,
  onClose,
  label,
  children,
  panelClassName = 'w-60 max-w-[85vw]',
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useOverlayBehavior(open, onClose, panelRef);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-[#2F140D]/45 overlay-fade"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} className={`h-full sheet-in ${panelClassName}`}>
        {children}
      </div>
    </div>
  );
}
