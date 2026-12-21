import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, Star, X } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useStorefront } from '../../context/StorefrontContext';
import { useCart } from '../../context/CartContext';
import { CatalogPackage } from '../../types';
import { formatRp } from '../../lib/format';
import { BespokeContactBand } from '../../components/BespokeContactBand';
import { CocoaBeanCursor, useCocoaBeanCursor } from '../../components/CocoaBeanCursor';

gsap.registerPlugin(ScrollTrigger);

const COLLECTIONS = [
  'All',
  'Pralines',
  'Events',
  'Mendiants',
  'Nama',
  'Mix & Combo',
  'Seasonal',
];

const CATALOG_BOX_IMAGE_BY_ID: Record<string, string> = {
  'love-box-12': '/assets/Box/valentine-love-12pcs.jpg',
  'birthday-box-12': '/assets/Box/happy-birthday-12pcs-black.jpg',
  'birthday-botanical-12': '/assets/Box/happy-birthday-12pcs-botanical.jpg',
  'thank-you-box-12': '/assets/Box/thank-you-12pcs.jpg',
  'birthday-box-17': '/assets/Box/happy-birthday-17pcs.jpg',
  'anniversary-box-20': '/assets/Box/happy-anniversary-20pcs.jpg',
  'birthday-box-20': '/assets/Box/happy-birthday-20pcs.jpg',
  'thank-you-box-20': '/assets/Box/thank-you-20pcs.jpg',
  'love-box-20': '/assets/Box/valentine-love-20pcs.jpg',
  'art-classic-10': '/assets/Box/art-pralines-10pcs-classic.jpg',
  'art-assorted-14': '/assets/Box/art-pralines-14pcs-assorted.jpg',
  'art-box-15': '/assets/Box/art-pralines-15pcs.jpg',
  'art-flower-24': '/assets/Box/art-pralines-24pcs-flower.jpg',
  'passion-box-10': '/assets/Box/passion-pralines-10pcs.jpg',
  'passion-box-15': '/assets/Box/passion-pralines-15pcs.jpg',
  'passion-box-24': '/assets/Box/passion-pralines-24pcs.jpg',
  'mendiant-assorted-10': '/assets/Box/mendiant-10pcs-assorted.jpg',
  'mendiant-dark-milk-10': '/assets/Box/mendiant-10pcs-dark-and-milk.jpg',
  'nama-signature': '/assets/Box/nama-signature.jpg',
  'nama-5-flavours': '/assets/Box/nama-5-flavours.jpg',
  'mixed-pralines-mendiants': '/assets/Box/mixed-pralines-and-mendiants-24pcs.jpg',
  'christmas-bonbons-10': '/assets/Box/christmas-bonbons-10pcs.jpg',
  'christmas-tree-12': '/assets/Box/christmas-tree-ornaments-12pcs.jpg',
  'christmas-box-20': '/assets/Box/christmas-tree-20pcs.jpg',
  'christmas-flower-24': '/assets/Box/christmas-flower-24pcs-red-cover.jpg',
  'easter-box-24': '/assets/Box/easter-garden-24pcs.jpg',
};

function resolvePackageImage(pkg: CatalogPackage): string {
  return CATALOG_BOX_IMAGE_BY_ID[pkg.id] ?? pkg.imageUrl;
}

function normalizeCollectionParam(raw: string | null): string {
  if (!raw) return 'All';
  if (raw === 'Art Pralines' || raw === 'Passion Pralines') return 'Pralines';
  return COLLECTIONS.includes(raw) ? raw : 'All';
}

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

export function CatalogPage() {
  const { data, loading, boxesById, skusById } = useStorefront();
  const { cartSkuUsage } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialColParam = searchParams.get('collection');
  const [activeCollection, setActiveCollection] = useState<string>(() =>
    normalizeCollectionParam(initialColParam)
  );
  const [search, setSearch] = useState('');
  const [noAlcohol, setNoAlcohol] = useState(false);
  const [noNuts, setNoNuts] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }, []);

  const { cursorRef, handleCardEnter, handleCardMove, handleCardLeave } =
    useCocoaBeanCursor(prefersReducedMotion);

  useEffect(() => {
    const colParam = searchParams.get('collection');
    setActiveCollection(normalizeCollectionParam(colParam));
  }, [searchParams]);

  useEffect(() => {
    if (!filterPopoverOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(e.target as Node | null)) {
        setFilterPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterPopoverOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filterPopoverOpen]);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const words = pageRef.current?.querySelectorAll('[data-catalog-word]');
        if (words?.length) {
          gsap.fromTo(
            words,
            { opacity: 0, scale: 1.16, y: 10, filter: 'blur(8px)' },
            {
              opacity: 1,
              scale: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.75,
              stagger: 0.08,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
            }
          );
        }

        const desc = pageRef.current?.querySelector('[data-catalog-desc]');
        if (desc) {
          gsap.fromTo(
            desc,
            { opacity: 0, y: 14, filter: 'blur(5px)' },
            {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.75,
              delay: 0.14,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
            }
          );
        }
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  function handleSelectCollection(col: string) {
    setActiveCollection(col);
    const next = new URLSearchParams(searchParams);
    if (col === 'All') {
      next.delete('collection');
    } else {
      next.set('collection', col);
    }
    setSearchParams(next, { replace: true });
  }

  function getPackageAllergens(pkg: CatalogPackage): { hasAlcohol: boolean; hasNuts: boolean } {
    const checkIds: string[] = [];
    if (pkg.productKind === 'customizable_box' && pkg.defaultSlots) {
      pkg.defaultSlots.forEach((sid) => {
        if (sid) checkIds.push(sid);
      });
    } else if (pkg.options && pkg.options.length > 0) {
      const opt = pkg.options[0];
      checkIds.push(opt.skuId);
    } else if (pkg.fixedComponents) {
      pkg.fixedComponents.forEach((c) => checkIds.push(c.skuId));
    }

    let hasAlcohol = false;
    let hasNuts = false;
    for (const sid of checkIds) {
      const sku = skusById[sid];
      if (!sku) continue;
      if (sku.alcohol) hasAlcohol = true;
      if (sku.nuts) hasNuts = true;
    }
    return { hasAlcohol, hasNuts };
  }

  function optionMatchesDiet(skuId: string): boolean {
    const sku = skusById[skuId];
    if (!sku) return true;
    if (noAlcohol && sku.alcohol) return false;
    if (noNuts && sku.nuts) return false;
    return true;
  }

  const packages = useMemo(() => {
    const list = data?.packages || [];
    const byCol =
      activeCollection === 'All'
        ? list
        : activeCollection === 'Pralines'
        ? list.filter((p) => p.collection === 'Art Pralines' || p.collection === 'Passion Pralines')
        : list.filter((p) => p.collection === activeCollection);

    const byDiet = byCol.filter((pkg) => {
      if (!noAlcohol && !noNuts) return true;
      if (pkg.productKind === 'customizable_box') {
        return true;
      }
      if (pkg.options && pkg.options.length > 0) {
        return pkg.options.some((opt) => optionMatchesDiet(opt.skuId));
      }
      if (pkg.fixedComponents && pkg.fixedComponents.length > 0) {
        return pkg.fixedComponents.every((c) => optionMatchesDiet(c.skuId));
      }
      return true;
    });

    const q = search.trim().toLowerCase();
    if (!q) return byDiet;
    return byDiet.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.collection.toLowerCase().includes(q)
    );
  }, [data, activeCollection, search, noAlcohol, noNuts, skusById]);

  function evaluatePackageStock(pkg: CatalogPackage) {
    const reqs: Record<string, number> = {};
    if (pkg.productKind === 'customizable_box' && pkg.boxTemplateId) {
      const box = boxesById[pkg.boxTemplateId];
      if (box) reqs[box.packagingSkuId] = (reqs[box.packagingSkuId] || 0) + 1;
      if (pkg.topperId && pkg.topperId !== 'none') {
        const topperSkuId = `topper-${pkg.topperId}`;
        if (skusById[topperSkuId]) reqs[topperSkuId] = (reqs[topperSkuId] || 0) + 1;
      }
      (pkg.defaultSlots || []).forEach((sid) => {
        if (sid) reqs[sid] = (reqs[sid] || 0) + 1;
      });
    } else if (pkg.options && pkg.options.length > 0) {
      const opt = pkg.options[0];
      reqs[opt.skuId] = 1;
    } else if (pkg.fixedComponents) {
      pkg.fixedComponents.forEach((c) => {
        reqs[c.skuId] = (reqs[c.skuId] || 0) + c.qty;
      });
    }

    const missingPackaging: string[] = [];
    const missingFlavors: string[] = [];
    for (const [skuId, needed] of Object.entries(reqs)) {
      const sku = skusById[skuId];
      if (!sku) continue;
      const remainingAfterCart = sku.available - (cartSkuUsage[skuId] || 0);
      if (remainingAfterCart < needed) {
        if (sku.skuType === 'art_praline' || sku.skuType === 'passion_praline') {
          missingFlavors.push(cleanCopy(sku.name));
        } else {
          missingPackaging.push(cleanCopy(sku.name));
        }
      }
    }

    return {
      reqs,
      canBuyDirect: missingPackaging.length === 0 && missingFlavors.length === 0,
      needsSwap:
        pkg.productKind === 'customizable_box' &&
        missingPackaging.length === 0 &&
        missingFlavors.length > 0,
      soldOut:
        missingPackaging.length > 0 ||
        (pkg.productKind !== 'customizable_box' && missingFlavors.length > 0),
      missingLabel: [...missingPackaging, ...missingFlavors].slice(0, 2).join(', '),
    };
  }

  const hasActiveFilter = activeCollection !== 'All' || search.trim() !== '' || noAlcohol || noNuts;
  const hasDietaryFilter = noAlcohol || noNuts;
  const headingWords = 'Our Chocolates'.split(' ');

  return (
    <div ref={pageRef} className="bg-white text-[#2F140D] overflow-x-clip">
      {/* Header & Studio Search / Filter Bar */}
      <section className="bg-white pt-10 sm:pt-14 pb-0 border-b border-[#E6DED3]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="space-y-2.5 max-w-2xl">
              <h1
                aria-label="Our Chocolates"
                className="font-display text-[44px] sm:text-[58px] lg:text-[66px] font-normal leading-[1.04] tracking-[-0.01em] text-[#2F140D]"
              >
                {headingWords.map((word, idx) => (
                  <Fragment key={`${word}-${idx}`}>
                    <span
                      data-catalog-word
                      aria-hidden="true"
                      className="inline-block will-change-[transform,opacity,filter]"
                    >
                      {word}
                    </span>
                    {idx < headingWords.length - 1 ? ' ' : null}
                  </Fragment>
                ))}
              </h1>
              <p
                data-catalog-desc
                className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#5C463E] will-change-[transform,opacity,filter]"
              >
                Order ready-to-gift boxes straight away, or pick your own flavours inside any custom
                praline box.
              </p>
            </div>

            {/* Minimal Studio Search + Filter Popover Control (matches CustomizerPage) */}
            <div
              ref={filterPopoverRef}
              className="relative w-full lg:w-[360px] shrink-0"
            >
              <div className="flex items-end gap-3">
                <div className="flex-1 relative border-b border-[#2F140D]/55 focus-within:border-[#2F140D] transition-colors">
                  <label htmlFor="catalog-search" className="sr-only">
                    Search chocolates or flavours
                  </label>
                  <input
                    id="catalog-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search chocolates or flavours"
                    className="w-full py-2 pr-7 bg-transparent text-[14.5px] text-[#2F140D] placeholder:text-[#9A8A82] focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className={`absolute right-0 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#5C463E] hover:text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Dietary filters"
                  aria-expanded={filterPopoverOpen}
                  aria-haspopup="dialog"
                  onClick={() => setFilterPopoverOpen((o) => !o)}
                  className={`relative w-10 h-10 shrink-0 rounded-[2px] bg-[#2F140D] text-white hover:bg-[#431E14] flex items-center justify-center transition-colors cursor-pointer ${FOCUS_RING}`}
                >
                  <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
                  {hasDietaryFilter && (
                    <span
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#A67C3B] ring-2 ring-white"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>

              {filterPopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Dietary filters"
                  className="absolute right-0 top-full mt-2.5 z-40 w-[290px] sm:w-[320px] bg-white rounded-md shadow-[0_14px_38px_rgba(47,20,13,0.16)] border border-[#E6DED3] p-4 space-y-3"
                >
                  <div className="text-[12.5px] font-semibold text-[#5C463E]">Dietary</div>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                    <label className="inline-flex items-center gap-2.5 min-h-[40px] cursor-pointer text-[14.5px] text-[#2F140D] select-none">
                      <span className="relative inline-flex items-center justify-center w-5 h-5 shrink-0">
                        <input
                          type="checkbox"
                          checked={noAlcohol}
                          onChange={(e) => setNoAlcohol(e.target.checked)}
                          className={`peer appearance-none w-5 h-5 rounded-sm border border-[#5C463E] bg-white checked:bg-[#2F140D] checked:border-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                        />
                        <span
                          className="pointer-events-none absolute text-white text-[12px] font-bold leading-none opacity-0 peer-checked:opacity-100"
                          aria-hidden="true"
                        >
                          &#10003;
                        </span>
                      </span>
                      <span>No Alcohol</span>
                    </label>

                    <label className="inline-flex items-center gap-2.5 min-h-[40px] cursor-pointer text-[14.5px] text-[#2F140D] select-none">
                      <span className="relative inline-flex items-center justify-center w-5 h-5 shrink-0">
                        <input
                          type="checkbox"
                          checked={noNuts}
                          onChange={(e) => setNoNuts(e.target.checked)}
                          className={`peer appearance-none w-5 h-5 rounded-sm border border-[#5C463E] bg-white checked:bg-[#2F140D] checked:border-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                        />
                        <span
                          className="pointer-events-none absolute text-white text-[12px] font-bold leading-none opacity-0 peer-checked:opacity-100"
                          aria-hidden="true"
                        >
                          &#10003;
                        </span>
                      </span>
                      <span>No Nuts</span>
                    </label>
                  </div>

                  {hasDietaryFilter && (
                    <p className="text-[13px] leading-[1.45] text-[#5C463E]">
                      Custom boxes remain listed because you can pick matching flavours inside.
                    </p>
                  )}

                  <div className="border-t border-[#E6DED3] pt-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setNoAlcohol(false);
                        setNoNuts(false);
                      }}
                      className={`text-[13.5px] text-[#6B232D] underline underline-offset-4 hover:text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterPopoverOpen(false)}
                      className={`text-[13.5px] font-medium text-[#2F140D] hover:text-[#A67C3B] cursor-pointer ${FOCUS_RING}`}
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Underline Category Tabs */}
          <div
            className="flex gap-6 sm:gap-8 overflow-x-auto no-scrollbar pt-1"
            role="tablist"
            aria-label="Chocolate categories"
          >
            {COLLECTIONS.map((col) => {
              const active = activeCollection === col;
              return (
                <button
                  key={col}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectCollection(col)}
                  className={`pb-3.5 pt-2 inline-flex items-center text-[15px] whitespace-nowrap border-b-2 -mb-px transition-colors min-h-[44px] cursor-pointer ${
                    active
                      ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                      : 'border-transparent text-[#5C463E] hover:text-[#2F140D]'
                  } ${FOCUS_RING}`}
                >
                  {col}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Product Grid */}
      <section className="bg-white py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
            <p className="text-[14.5px] text-[#5C463E]">
              Showing{' '}
              <span className="tabular-price font-semibold text-[#2F140D]">{packages.length}</span>{' '}
              {packages.length === 1 ? 'item' : 'items'}
              {activeCollection !== 'All' ? ` in ${activeCollection}` : ''}
              {noAlcohol ? ', No Alcohol' : ''}
              {noNuts ? ', No Nuts' : ''}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setNoAlcohol(false);
                  setNoNuts(false);
                  handleSelectCollection('All');
                }}
                className={`inline-flex items-center min-h-[40px] text-[14.5px] font-medium text-[#6B232D] underline underline-offset-4 hover:text-[#2F140D] cursor-pointer rounded-sm ${FOCUS_RING}`}
              >
                Clear filters
              </button>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-9 gap-y-14">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="space-y-4">
                  <div className="aspect-[4/3] rounded-[2px] bg-[#F3F2F0] animate-pulse" />
                  <div className="h-6 w-2/3 bg-[#F3F2F0] rounded-sm animate-pulse" />
                  <div className="h-4 w-full bg-[#F3F2F0] rounded-sm animate-pulse" />
                </div>
              ))}
            </div>
          ) : packages.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <h2 className="font-display text-[32px] font-normal text-[#2F140D]">
                No chocolates match your selection
              </h2>
              <p className="text-[15.5px] text-[#5C463E] max-w-md mx-auto">
                Clear your filters or build your own box with the flavours you prefer.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setNoAlcohol(false);
                    setNoNuts(false);
                    handleSelectCollection('All');
                  }}
                  className={`px-6 h-[46px] rounded-[2px] bg-[#F3F2F0] hover:bg-[#E6DED3] text-[15px] font-medium text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                >
                  Show All Chocolates
                </button>
                <Link
                  to="/customize"
                  className={`inline-flex items-center justify-center px-7 h-[46px] rounded-[2px] bg-[#2F140D] hover:bg-[#431E14] font-display text-[19px] font-normal text-white ${FOCUS_RING}`}
                >
                  Build Your Box
                </Link>
              </div>
            </div>
          ) : (
            <div
              onMouseLeave={handleCardLeave}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-9 gap-y-14"
            >
              {packages.map((pkg) => {
                const stock = evaluatePackageStock(pkg);
                const isCustom = pkg.productKind === 'customizable_box';
                const displayPrice = pkg.priceIdr;
                const allergens = getPackageAllergens(pkg);
                const defaultAllergenNote =
                  isCustom &&
                  ((noAlcohol && allergens.hasAlcohol) || (noNuts && allergens.hasNuts));

                const statusBadge = stock.soldOut
                  ? { dot: 'bg-danger', label: 'Sold out' }
                  : stock.needsSwap
                  ? { dot: 'bg-gold-rule', label: 'Swap available' }
                  : null;

                return (
                  <Link
                    key={pkg.id}
                    to={`/customize?package=${pkg.id}`}
                    aria-label={`Customize ${cleanCopy(pkg.name)}`}
                    onMouseEnter={handleCardEnter}
                    onMouseMove={handleCardMove}
                    onMouseLeave={handleCardLeave}
                    className={`group flex flex-col h-full rounded-[2px] [@media(hover:hover)_and_(pointer:fine)]:cursor-none ${FOCUS_RING}`}
                  >
                    <article className="flex flex-col h-full">
                      <div className="aspect-[4/3] rounded-[2px] overflow-hidden bg-[#F3F2F0]">
                        <img
                          src={resolvePackageImage(pkg)}
                          alt={cleanCopy(pkg.name)}
                          draggable={false}
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (
                              !img.dataset.fallbackApplied &&
                              pkg.imageUrl &&
                              !pkg.imageUrl.startsWith('/assets/box/') &&
                              img.getAttribute('src') !== pkg.imageUrl
                            ) {
                              img.dataset.fallbackApplied = '1';
                              img.src = pkg.imageUrl;
                            }
                          }}
                          className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${
                            stock.soldOut ? 'opacity-65' : ''
                          }`}
                        />
                      </div>

                      <div className="pt-4 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 text-[13.5px] text-[#5C463E]">
                          <span>{isCustom ? 'Custom assortment' : 'Fixed assortment'}</span>
                          {pkg.isBestSeller && (
                            <span className="inline-flex items-center gap-1 text-gold-rule font-semibold whitespace-nowrap">
                              <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                              Best Seller
                            </span>
                          )}
                        </div>

                        <h2 className="mt-1 font-display text-[26px] sm:text-[28px] font-normal leading-[1.15] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                          {cleanCopy(pkg.name)}
                        </h2>

                        <p className="mt-2 text-[14.5px] leading-[1.58] text-[#5C463E]">
                          {cleanCopy(pkg.description)}
                        </p>

                        {defaultAllergenNote && (
                          <p className="mt-3 text-[14px] text-[#6B232D]">
                            Default flavours include{' '}
                            {noAlcohol && allergens.hasAlcohol && noNuts && allergens.hasNuts
                              ? 'alcohol and nuts'
                              : noAlcohol && allergens.hasAlcohol
                              ? 'alcohol'
                              : 'nuts'}
                            . Select this box to customise.
                          </p>
                        )}

                        {stock.needsSwap && (
                          <p className="mt-3 text-[14px] text-[#6B232D]">
                            {stock.missingLabel} is out of stock today. Choose another flavour to
                            order.
                          </p>
                        )}

                        <div className="pt-4 mt-auto">
                          <div className="pt-3.5 border-t border-[#E6DED3] flex flex-wrap items-center justify-between gap-2">
                            <span className="tabular-price text-[16.5px] font-semibold text-[#2F140D]">
                              {formatRp(displayPrice)}
                            </span>
                            {statusBadge && (
                              <span className="inline-flex items-center gap-2 text-[14px] text-[#2F140D]">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${statusBadge.dot}`}
                                  aria-hidden="true"
                                />
                                {statusBadge.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Bespoke & Large Orders Contact */}
      <BespokeContactBand
        title="Need a larger quantity or custom box design?"
        descriptionPrefix="For corporate hampers, wedding favours, or full-custom chocolate designs and ingredients beyond our ready catalog, message our team at"
        buttonLabel="Chat on WhatsApp"
        prefillMessage="Hello Louis-Aline Chocolatier, I would like to discuss a custom or bulk chocolate box order."
        storePhone={data?.store.phone}
        whatsappDigits={data?.store.whatsapp}
      />

      {/* Calm Invitation to Flavour Guide */}
      <section className="bg-[#F3F2F0] py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="font-display text-[34px] sm:text-[42px] font-normal leading-[1.15] text-[#2F140D]">
              Not sure which flavours to choose? Explore our Flavour Guide
            </h2>
            <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#5C463E]">
              See clear photos, shapes, plain taste notes, and allergen details for all 23
              hand-painted and classic dark and milk pralines.
            </p>
          </div>

          <Link
            to="/flavours"
            className={`inline-flex items-center justify-center px-7 h-[48px] rounded-[2px] bg-[#2F140D] hover:bg-[#431E14] text-white font-display text-[19px] font-normal whitespace-nowrap transition-colors ${FOCUS_RING}`}
          >
            View Flavour Guide
          </Link>
        </div>
      </section>

      {/* Cocoa bean "Customize" following cursor for Catalog product cards */}
      <CocoaBeanCursor ref={cursorRef} label="Customize" />
    </div>
  );
}
