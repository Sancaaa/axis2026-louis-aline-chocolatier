import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useCart } from '../context/CartContext';
import { useStorefront } from '../context/StorefrontContext';
import { formatRp } from '../lib/format';
import { LAWordmark } from './BrandMark';
import { CartDrawer } from './CartDrawer';

gsap.registerPlugin(ScrollTrigger);

export function StorefrontLayout({ hideFooter = false }: { hideFooter?: boolean }) {
  const { totalCount, subtotalIdr, openDrawer } = useCart();
  const { data } = useStorefront();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const footerRef = useRef<HTMLElement | null>(null);
  const footerTopRef = useRef<HTMLDivElement | null>(null);
  const footerBottomRef = useRef<HTMLDivElement | null>(null);

  const isHome = pathname === '/';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (hideFooter) return;

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(min-width: 769px) and (prefers-reduced-motion: no-preference)', () => {
        if (!footerRef.current || !footerTopRef.current || !footerBottomRef.current) return;

        gsap.fromTo(
          [footerTopRef.current, footerBottomRef.current],
          {
            y: -60,
            opacity: 0.75,
          },
          {
            y: 0,
            opacity: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: footerRef.current,
              start: 'top bottom',
              end: 'bottom bottom',
              scrub: 1,
              invalidateOnRefresh: true,
            },
          }
        );
      });
    }, footerRef);

    return () => ctx.revert();
  }, [pathname, hideFooter]);

  useEffect(() => {
    if (!isHome) {
      setPastHero(false);
      return;
    }
    const onScroll = () => {
      const collections = document.getElementById('collections');
      if (collections) {
        setPastHero(collections.getBoundingClientRect().top <= 76);
      } else {
        setPastHero(window.scrollY > window.innerHeight - 80);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [isHome]);

  const darkHeader = isHome && !pastHero;

  const deliveryHours = (data?.store.deliveryHours || '09:00 to 19:00 WITA').replace(
    /[\u2013\u2014]/g,
    ' to '
  );

  const navLinkClass = ({ isActive }: { isActive: boolean }) => {
    if (darkHeader) {
      return `inline-flex items-center min-h-[44px] text-[14.5px] whitespace-nowrap border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A46B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D] ${
        isActive
          ? 'border-[#C9A46B] text-white font-medium'
          : 'border-transparent text-[#EFE5DE]/90 hover:text-white'
      }`;
    }
    return `inline-flex items-center min-h-[44px] text-[14.5px] whitespace-nowrap border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 ${
      isActive
        ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
        : 'border-transparent text-[#5C463E] hover:text-[#2F140D]'
    }`;
  };

  const headerClasses = isHome
    ? `fixed top-0 inset-x-0 z-40 transition-colors duration-300 ${
        pastHero
          ? 'bg-white border-b border-[#E6DED3]'
          : mobileMenuOpen
            ? 'bg-[#2F140D] border-b border-white/10'
            : 'bg-transparent border-b border-transparent'
      }`
    : 'sticky top-0 z-40 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#E6DED3]';

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isHome ? 'bg-white' : 'bg-[#FAF8F4]'
      } text-[#2F140D]`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#2F140D] focus:text-[#FAF8F4] focus:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2"
      >
        Skip to main content
      </a>

      <header className={headerClasses}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 h-16 sm:h-[76px] flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center shrink-0 py-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2"
            aria-label="Louis-Aline Chocolatier Home"
          >
            <LAWordmark variant={darkHeader ? 'dark' : 'light'} size="sm" />
          </Link>

          {/* Desktop Shopping Navigation */}
          <nav className="hidden md:flex items-center gap-7 lg:gap-9" aria-label="Main navigation">
            <NavLink to="/catalog" className={navLinkClass}>
              Shop
            </NavLink>
            <NavLink to="/customize" className={navLinkClass}>
              Build a Box
            </NavLink>
            <NavLink to="/flavours" className={navLinkClass}>
              Flavour Guide
            </NavLink>
            <NavLink to="/track" className={navLinkClass}>
              Track &amp; Reorder
            </NavLink>
          </nav>

          {/* Right Bag & Mobile Menu */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={openDrawer}
              className={`inline-flex items-center gap-2 min-h-[44px] px-3 rounded-md text-[14.5px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 ${
                darkHeader
                  ? 'text-[#FAF8F4] hover:bg-white/10 focus-visible:ring-offset-[#2F140D]'
                  : 'text-[#2F140D] hover:bg-[#F3EFE9]'
              }`}
              aria-label={`Open shopping bag with ${totalCount} items`}
            >
              <ShoppingBag
                className={`w-[18px] h-[18px] stroke-[1.75] ${
                  darkHeader ? 'text-[#FAF8F4]' : 'text-[#2F140D]'
                }`}
                aria-hidden="true"
              />
              <span className="tabular-price">Bag ({totalCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`md:hidden w-11 h-11 -mr-2 flex items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 ${
                darkHeader
                  ? 'text-[#FAF8F4] hover:bg-white/10 focus-visible:ring-offset-[#2F140D]'
                  : 'text-[#2F140D] hover:bg-[#F3EFE9]'
              }`}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
              ) : (
                <Menu className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Shopping Drawer */}
        {mobileMenuOpen && (
          <nav
            className={`md:hidden border-t px-5 py-2 ${
              darkHeader
                ? 'border-white/10 bg-[#2F140D] text-[#FAF8F4]'
                : 'border-[#E6DED3] bg-white text-[#2F140D]'
            }`}
            aria-label="Mobile navigation"
          >
            {[
              { to: '/catalog', label: 'Shop' },
              { to: '/customize', label: 'Build a Box' },
              { to: '/flavours', label: 'Flavour Guide' },
              { to: '/track', label: 'Track & Reorder' },
            ].map((item, idx) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center min-h-[48px] text-[16px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 ${
                  idx < 3 ? (darkHeader ? 'border-b border-white/10' : 'border-b border-[#E6DED3]') : ''
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main
        id="main-content"
        className={`relative z-[2] flex-1 min-w-0 w-full overflow-x-clip ${
          isHome ? 'bg-white' : 'bg-[#FAF8F4]'
        }`}
      >
        <Outlet />
      </main>

      {/* Mobile Sticky Bag Bar */}
      {!hideFooter && totalCount > 0 && (
        <div className="md:hidden sticky bottom-0 z-30 bg-[#2F140D] text-[#FAF8F4] px-5 py-2.5 shadow-[0_-4px_16px_rgba(47,20,13,0.18)]">
          <button
            type="button"
            onClick={openDrawer}
            className="w-full min-h-[48px] flex items-center justify-between text-[15px] font-semibold text-[#FAF8F4] rounded-md px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]"
          >
            <span className="inline-flex items-center gap-2.5">
              <ShoppingBag className="w-4 h-4 text-secondary" aria-hidden="true" />
              <span className="tabular-price">View Bag ({totalCount})</span>
            </span>
            <span className="tabular-price">{formatRp(subtotalIdr)}</span>
          </button>
        </div>
      )}

      {!hideFooter && (
        <footer
          ref={footerRef}
          className="relative md:sticky md:bottom-0 md:left-0 z-[1] overflow-hidden bg-[#2F140D] text-[#FAF8F4]"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 pt-14 pb-12 sm:pt-16 sm:pb-14">
            <div
              ref={footerTopRef}
              className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12 will-change-transform"
            >
              <div className="md:col-span-5 space-y-5">
                <LAWordmark variant="dark" size="md" />
                <p className="text-[15px] leading-relaxed text-[#E6D9D1] max-w-sm">
                  Fresh handmade chocolate gifts crafted in small batches in Denpasar, Bali.
                </p>
              </div>

              <div className="md:col-span-4 space-y-3">
                <h2 className="font-sans text-[14px] font-semibold tracking-wide text-secondary">
                  Visit or Contact Us
                </h2>
                <p className="text-[14.5px] leading-relaxed text-[#E6D9D1]">
                  {data?.store.address ||
                    'Jl. Perumahan Gg. Buana Permai No.8 Blok 2A, Padangsambian, Denpasar Barat, Bali 80117'}
                </p>
                <div className="pt-1 space-y-1 text-[14.5px] text-[#E6D9D1]">
                  <p>
                    WhatsApp:{' '}
                    <span className="tabular-price text-secondary font-medium">
                      {data?.store.phone || '0818-0880-0006'}
                    </span>
                  </p>
                  <p>
                    Hours: <span className="tabular-price text-secondary">{deliveryHours}</span>
                  </p>
                </div>
              </div>

              <div className="md:col-span-3 space-y-3">
                <h2 className="font-sans text-[14px] font-semibold tracking-wide text-secondary">
                  Quick Links
                </h2>
                <ul className="space-y-1.5 text-[14.5px] text-[#E6D9D1]">
                  <li>
                    <Link
                      to="/catalog"
                      className="inline-flex items-center min-h-[36px] hover:text-[#FAF8F4] underline-offset-4 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]"
                    >
                      Shop
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/customize"
                      className="inline-flex items-center min-h-[36px] hover:text-[#FAF8F4] underline-offset-4 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]"
                    >
                      Build a Box
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/flavours"
                      className="inline-flex items-center min-h-[36px] hover:text-[#FAF8F4] underline-offset-4 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]"
                    >
                      Flavour Guide
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/track"
                      className="inline-flex items-center min-h-[36px] hover:text-[#FAF8F4] underline-offset-4 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]"
                    >
                      Track &amp; Reorder
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div
              ref={footerBottomRef}
              className="mt-12 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[13.5px] text-[#E6D9D1] will-change-transform"
            >
              <span>&copy; {new Date().getFullYear()} Louis-Aline Chocolatier. All rights reserved.</span>
              <span>Padangsambian, Denpasar Barat, Bali</span>
            </div>
          </div>
        </footer>
      )}

      <CartDrawer />
    </div>
  );
}
