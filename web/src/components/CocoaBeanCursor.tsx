import {
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
} from 'react';
import gsap from 'gsap';

function isFinePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

/**
 * Tracks pointer movement with GSAP quickTo for the floating CocoaBeanCursor
 * and hides cleanly on pointer leave or page scroll.
 */
export function useCocoaBeanCursor(prefersReducedMotion: boolean) {
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const quickXRef = useRef<gsap.QuickToFunc | null>(null);
  const quickYRef = useRef<gsap.QuickToFunc | null>(null);

  const hideCursor = useCallback(() => {
    const cursor = cursorRef.current;
    if (!cursor) return;
    gsap.to(cursor, {
      scale: 0.52,
      rotate: -8,
      opacity: 0,
      duration: prefersReducedMotion ? 0.01 : 0.16,
      ease: 'power2.in',
      overwrite: 'auto',
    });
  }, [prefersReducedMotion]);

  useEffect(() => {
    const cursor = cursorRef.current;
    if (!cursor) return;

    const ctx = gsap.context(() => {
      gsap.set(cursor, {
        xPercent: -50,
        yPercent: -50,
        scale: 0.52,
        rotate: -8,
        opacity: 0,
      });
      const duration = prefersReducedMotion ? 0.01 : 0.24;
      quickXRef.current = gsap.quickTo(cursor, 'x', { duration, ease: 'power3.out' });
      quickYRef.current = gsap.quickTo(cursor, 'y', { duration, ease: 'power3.out' });
    }, cursor);

    const onScrollOrBlur = () => hideCursor();
    window.addEventListener('scroll', onScrollOrBlur, { passive: true });
    window.addEventListener('blur', onScrollOrBlur);

    return () => {
      quickXRef.current = null;
      quickYRef.current = null;
      window.removeEventListener('scroll', onScrollOrBlur);
      window.removeEventListener('blur', onScrollOrBlur);
      ctx.revert();
    };
  }, [prefersReducedMotion, hideCursor]);

  const handleCardEnter = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (!isFinePointer() || !cursorRef.current) return;
      gsap.set(cursorRef.current, { x: e.clientX, y: e.clientY });
      gsap.to(cursorRef.current, {
        scale: 1,
        rotate: 0,
        opacity: 1,
        duration: prefersReducedMotion ? 0.01 : 0.24,
        ease: prefersReducedMotion ? 'none' : 'back.out(1.4)',
        overwrite: 'auto',
      });
    },
    [prefersReducedMotion]
  );

  const handleCardMove = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (!isFinePointer()) return;
    quickXRef.current?.(e.clientX);
    quickYRef.current?.(e.clientY);
  }, []);

  return {
    cursorRef,
    handleCardEnter,
    handleCardMove,
    handleCardLeave: hideCursor,
  };
}

export interface CocoaBeanCursorProps {
  label: string;
}

/**
 * Floating roasted cocoa bean SVG cursor badge for product and flavour cards.
 */
export const CocoaBeanCursor = forwardRef<HTMLDivElement, CocoaBeanCursorProps>(
  function CocoaBeanCursor({ label }, ref) {
    const gradId = useId();

    return (
      <div
        ref={ref}
        aria-hidden="true"
        className="hidden md:flex fixed top-0 left-0 z-50 pointer-events-none select-none opacity-0 w-[118px] h-[84px] items-center justify-center will-change-transform drop-shadow-[0_12px_22px_rgba(24,10,5,0.34)]"
      >
        <svg
          viewBox="0 0 118 84"
          className="absolute inset-0 w-full h-full overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient id={gradId} x1="16" y1="8" x2="98" y2="76" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3E1D13" />
              <stop offset="52%" stopColor="#2F140D" />
              <stop offset="100%" stopColor="#1E0B06" />
            </linearGradient>
          </defs>

          {/* Organic asymmetrical roasted cocoa bean silhouette */}
          <path
            d="M11 45C10 27 28 11 56 9C85 7 107 20 108 40C109 61 88 76 59 75C31 74 12 62 11 45Z"
            fill={`url(#${gradId})`}
            stroke="#5A3327"
            strokeWidth="1.25"
          />

          {/* Subtle cocoa bean husk highlight and crease ribs (kept clear of center label) */}
          <path
            d="M24 26C41 16 74 15 94 25"
            stroke="#9E6E24"
            strokeOpacity="0.38"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <path
            d="M26 59C45 67 74 67 93 57"
            stroke="#5A3327"
            strokeOpacity="0.7"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <path
            d="M17 44C23 41 28 40 31 41M89 41C94 40 99 41 103 43"
            stroke="#9E6E24"
            strokeOpacity="0.28"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </svg>

        <span className="relative z-10 font-display text-[17.5px] font-normal leading-none tracking-[0.02em] text-[#FAF8F4] pb-0.5">
          {label}
        </span>
      </div>
    );
  }
);
