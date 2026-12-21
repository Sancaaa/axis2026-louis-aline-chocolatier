import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SlidersHorizontal, Star, X } from 'lucide-react';
import gsap from 'gsap';
import { useStorefront } from '../../context/StorefrontContext';
import { useCart } from '../../context/CartContext';
import { SkuItem } from '../../types';
import { getTastingProfile } from '../../data/tastingNotes';
import { BespokeContactBand } from '../../components/BespokeContactBand';
import { CocoaBeanCursor, useCocoaBeanCursor } from '../../components/CocoaBeanCursor';
import {
  getIngredientMeta,
  INGREDIENT_FILTERS,
  type IngredientFlagKey,
  type IngredientFlags,
} from '../../data/chocolateIngredients';

type PrimaryTab = 'pralines' | 'nama' | 'mendiants';
type PralineStyle = 'all' | 'art' | 'passion';
type ShapeFilter = 'all' | 'leaf' | 'heart' | 'round' | 'square' | 'pyramid';
type ViewMode = 'whole' | 'cut';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2';

const SHAPE_LABELS: Record<string, string> = {
  leaf: 'Leaf',
  heart: 'Heart',
  round: 'Round',
  square: 'Square',
  pyramid: 'Pyramid',
};

const SHAPE_OPTIONS: Array<{ id: ShapeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'leaf', label: 'Leaf' },
  { id: 'heart', label: 'Heart' },
  { id: 'round', label: 'Round' },
  { id: 'square', label: 'Square' },
  { id: 'pyramid', label: 'Pyramid' },
];

const MENDIANT_PREFERRED_ORDER = [
  'mendiant-dark',
  'mendiant-milk',
  'mendiant-white',
  'mendiant-matcha',
  'mendiant-ruby',
];

const MENDIANT_BASE_LABELS: Record<string, string> = {
  'mendiant-dark': 'Dark Chocolate',
  'mendiant-milk': 'Milk Chocolate',
  'mendiant-white': 'White Chocolate',
  'mendiant-matcha': 'Matcha Chocolate',
  'mendiant-ruby': 'Ruby Chocolate',
};

const MENDIANT_IMAGE_BY_ID: Record<string, string> = {
  'mendiant-dark': '/assets/Mendiant/34/mendiant-dark-orange.png',
  'mendiant-milk': '/assets/Mendiant/34/mendiant-dark-fig.png',
  'mendiant-white': '/assets/Mendiant/34/mendiant-white-wreath.png',
  'mendiant-matcha': '/assets/Mendiant/34/mendiant-matcha.png',
  'mendiant-ruby': '/assets/Mendiant/34/mendiant-ruby.png',
};

const NAMA_PRICE_NOTE: Record<string, string | null> = {
  cognac: '+Rp 50.000',
};

const EMPTY_EXCLUDES: Record<IngredientFlagKey, boolean> = {
  nuts: false,
  alcohol: false,
  dairy: false,
  gluten: false,
  fruit: false,
  coffee: false,
};

function cleanCopy(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s*\u2013\s*/g, ' to ')
    .replace(/\s*\u00B7\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sortFlavours(list: SkuItem[]): SkuItem[] {
  return [...list].sort((a, b) => {
    const aBest = a.isBestSeller ? 1 : 0;
    const bBest = b.isBestSeller ? 1 : 0;
    if (aBest !== bBest) return bBest - aBest;
    const aSold = a.totalSold ?? 0;
    const bSold = b.totalSold ?? 0;
    if (aSold !== bSold) return bSold - aSold;
    return cleanCopy(a.name).localeCompare(cleanCopy(b.name));
  });
}

function sortMendiantCoins(list: SkuItem[]): SkuItem[] {
  return [...list].sort((a, b) => {
    const ia = MENDIANT_PREFERRED_ORDER.indexOf(a.id);
    const ib = MENDIANT_PREFERRED_ORDER.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return cleanCopy(a.name).localeCompare(cleanCopy(b.name));
  });
}

function getShapeLabel(shape: SkuItem['shape']): string {
  if (!shape) return 'Praline';
  return SHAPE_LABELS[shape] || `${shape.charAt(0).toUpperCase()}${shape.slice(1)}`;
}

function matchesExcludes(
  flags: IngredientFlags,
  excluded: Record<IngredientFlagKey, boolean>
): boolean {
  for (const f of INGREDIENT_FILTERS) {
    if (excluded[f.key] && flags[f.key]) return false;
  }
  return true;
}

function IngredientSymbolsRow({ flags }: { flags: IngredientFlags }) {
  const active = INGREDIENT_FILTERS.filter((f) => flags[f.key]);
  if (active.length === 0) return <span className="text-[13px] text-[#5C463E]">Pure cocoa</span>;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" aria-label="Contains">
      {active.map((f) => (
        <span
          key={f.key}
          title={`Contains ${f.label.toLowerCase()}`}
          className={`inline-flex items-center gap-1.5 text-[12.5px] ${
            f.isMajorAllergen ? 'font-medium text-[#6B232D]' : 'text-[#5C463E]'
          }`}
        >
          <img
            src={f.icon}
            alt=""
            aria-hidden="true"
            className="w-[18px] h-[18px] object-contain shrink-0 select-none"
            draggable={false}
          />
          <span>{f.label}</span>
        </span>
      ))}
    </div>
  );
}

export function FlavourGuidePage() {
  const { data, loading, skusById, mendiantCoins: rawMendiantCoins, flavourProfiles } = useStorefront();
  const { cartSkuUsage } = useCart();

  const [activeTab, setActiveTab] = useState<PrimaryTab>('pralines');
  const [pralineStyle, setPralineStyle] = useState<PralineStyle>('all');
  const [shapeFilter, setShapeFilter] = useState<ShapeFilter>('all');
  const [search, setSearch] = useState('');
  const [excluded, setExcluded] = useState<Record<IngredientFlagKey, boolean>>(EMPTY_EXCLUDES);
  const [viewMode, setViewMode] = useState<ViewMode>('whole');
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
        const words = pageRef.current?.querySelectorAll('[data-flavour-word]');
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

        const desc = pageRef.current?.querySelector('[data-flavour-desc]');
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

  const { cursorRef, handleCardEnter, handleCardMove, handleCardLeave } =
    useCocoaBeanCursor(prefersReducedMotion);

  const allPralines = useMemo(() => {
    const skus = (data?.skus || []).filter(
      (s) => s.skuType === 'art_praline' || s.skuType === 'passion_praline'
    );
    return sortFlavours(skus);
  }, [data]);

  const mendiantCoins = useMemo(() => sortMendiantCoins(rawMendiantCoins), [rawMendiantCoins]);
  const query = search.trim().toLowerCase();

  const baseFilteredPralines = useMemo(() => {
    return allPralines.filter((sku) => {
      const meta = getIngredientMeta(flavourProfiles, 'praline', sku.id);
      const flags: IngredientFlags = meta?.flags ?? {
        nuts: Boolean(sku.nuts),
        alcohol: Boolean(sku.alcohol),
        dairy: false,
        gluten: false,
        fruit: false,
        coffee: false,
      };
      if (!matchesExcludes(flags, excluded)) return false;
      if (shapeFilter !== 'all' && sku.shape !== shapeFilter) return false;
      if (!query) return true;

      const profile = getTastingProfile(sku.id);
      const haystack = [
        sku.name,
        profile?.shortNote,
        meta?.desc,
        sku.description,
        ...(meta?.keyIngredients || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [allPralines, excluded, shapeFilter, query, flavourProfiles]);

  const artFilteredCount = useMemo(
    () => baseFilteredPralines.filter((s) => s.skuType === 'art_praline').length,
    [baseFilteredPralines]
  );

  const passionFilteredCount = useMemo(
    () => baseFilteredPralines.filter((s) => s.skuType === 'passion_praline').length,
    [baseFilteredPralines]
  );

  const visiblePralines = useMemo(() => {
    if (pralineStyle === 'art') {
      return baseFilteredPralines.filter((s) => s.skuType === 'art_praline');
    }
    if (pralineStyle === 'passion') {
      return baseFilteredPralines.filter((s) => s.skuType === 'passion_praline');
    }
    return baseFilteredPralines;
  }, [baseFilteredPralines, pralineStyle]);

  const namaProfiles = useMemo(
    () => flavourProfiles.filter((profile) => profile.category === 'nama'),
    [flavourProfiles]
  );

  const visibleNama = useMemo(() => {
    return namaProfiles.filter((fl) => {
      const flags: IngredientFlags = fl.flags;
      if (!matchesExcludes(flags, excluded)) return false;
      if (!query) return true;

      const haystack = [fl.name, fl.desc, ...(fl.keyIngredients || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [namaProfiles, excluded, query]);

  const visibleMendiants = useMemo(() => {
    return mendiantCoins.filter((sku) => {
      const meta = getIngredientMeta(flavourProfiles, 'mendiant', sku.id);
      const flags: IngredientFlags = meta?.flags ?? {
        nuts: Boolean(sku.nuts),
        alcohol: Boolean(sku.alcohol),
        dairy: false,
        gluten: false,
        fruit: false,
        coffee: false,
      };
      if (!matchesExcludes(flags, excluded)) return false;
      if (!query) return true;

      const profile = getTastingProfile(sku.id);
      const haystack = [
        sku.name,
        profile?.shortNote,
        meta?.desc,
        sku.description,
        ...(meta?.keyIngredients || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [mendiantCoins, excluded, query, flavourProfiles]);

  const pralineTabCount = loading ? 23 : allPralines.length;
  const namaTabCount = loading ? 6 : namaProfiles.length;
  const mendiantTabCount = loading ? 5 : mendiantCoins.length;

  const hasPopoverFilter =
    Object.values(excluded).some(Boolean) || (activeTab === 'pralines' && shapeFilter !== 'all');
  const hasAnyFilter =
    hasPopoverFilter ||
    query !== '' ||
    (activeTab === 'pralines' && pralineStyle !== 'all');

  const activeExcludeLabels = INGREDIENT_FILTERS.filter((f) => excluded[f.key]).map(
    (f) => f.excludeLabel
  );

  const clearAllFilters = () => {
    setSearch('');
    setExcluded(EMPTY_EXCLUDES);
    setShapeFilter('all');
    setPralineStyle('all');
  };

  const headingWords = 'Flavour Guide'.split(' ');

  return (
    <div ref={pageRef} className="bg-white text-[#2F140D] overflow-x-clip">
      {/* Header & Studio Search / Filter Bar */}
      <section className="bg-white pt-10 sm:pt-14 pb-0 border-b border-[#E6DED3]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="space-y-2.5 max-w-2xl">
              <h1
                aria-label="Flavour Guide"
                className="font-display text-[44px] sm:text-[58px] lg:text-[66px] font-normal leading-[1.04] tracking-[-0.01em] text-[#2F140D]"
              >
                {headingWords.map((word, idx) => (
                  <Fragment key={`${word}-${idx}`}>
                    <span
                      data-flavour-word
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
                data-flavour-desc
                className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#5C463E] will-change-[transform,opacity,filter]"
              >
                Explore {pralineTabCount} pralines, {namaTabCount} fresh Nama ganache flavours, and{' '}
                {mendiantTabCount} topped Mendiant coins handcrafted daily in Denpasar.
              </p>
            </div>

            {/* Minimal Studio Search + Allergen / Shape Filter Popover */}
            <div ref={filterPopoverRef} className="relative w-full lg:w-[360px] shrink-0">
              <div className="flex items-end gap-3">
                <div className="flex-1 relative border-b border-[#2F140D]/55 focus-within:border-[#2F140D] transition-colors">
                  <label htmlFor="flavour-search" className="sr-only">
                    Search flavour or ingredient
                  </label>
                  <input
                    id="flavour-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search flavour or ingredient"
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
                  aria-label="Allergen and shape filters"
                  aria-expanded={filterPopoverOpen}
                  aria-haspopup="dialog"
                  onClick={() => setFilterPopoverOpen((o) => !o)}
                  className={`relative w-10 h-10 shrink-0 rounded-[2px] bg-[#2F140D] text-white hover:bg-[#431E14] flex items-center justify-center transition-colors cursor-pointer ${FOCUS_RING}`}
                >
                  <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
                  {hasPopoverFilter && (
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
                  aria-label="Allergen and shape filters"
                  className="absolute right-0 top-full mt-2.5 z-40 w-[300px] sm:w-[340px] bg-white rounded-md shadow-[0_14px_38px_rgba(47,20,13,0.16)] border border-[#E6DED3] p-4 space-y-4"
                >
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#5C463E]">
                      Exclude Ingredients
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                      {INGREDIENT_FILTERS.map((item) => (
                        <label
                          key={item.key}
                          className="inline-flex items-center gap-2 min-h-[38px] cursor-pointer text-[14px] text-[#2F140D] select-none"
                        >
                          <span className="relative inline-flex items-center justify-center w-4 h-4 shrink-0">
                            <input
                              type="checkbox"
                              checked={excluded[item.key]}
                              onChange={(e) =>
                                setExcluded((prev) => ({ ...prev, [item.key]: e.target.checked }))
                              }
                              className={`peer appearance-none w-4 h-4 rounded-sm border border-[#5C463E] bg-white checked:bg-[#2F140D] checked:border-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                            />
                            <span
                              className="pointer-events-none absolute text-white text-[11px] font-bold leading-none opacity-0 peer-checked:opacity-100"
                              aria-hidden="true"
                            >
                              &#10003;
                            </span>
                          </span>
                          <img
                            src={item.icon}
                            alt=""
                            aria-hidden="true"
                            className="w-4 h-4 object-contain shrink-0 select-none"
                            draggable={false}
                          />
                          <span>{item.excludeLabel}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {activeTab === 'pralines' && (
                    <div className="border-t border-[#E6DED3] pt-3">
                      <div className="text-[12.5px] font-semibold text-[#5C463E]">Shape</div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {SHAPE_OPTIONS.map((opt) => {
                          const active = shapeFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setShapeFilter(opt.id)}
                              className={`px-3 py-1.5 rounded-[2px] text-[13px] transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#2F140D] text-white font-medium'
                                  : 'bg-[#F3F2F0] text-[#2F140D] hover:bg-[#E6DED3]'
                              } ${FOCUS_RING}`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="border-t border-[#E6DED3] pt-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setExcluded(EMPTY_EXCLUDES);
                        setShapeFilter('all');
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

          {/* Underline Primary Category Tabs */}
          <div
            className="flex gap-6 sm:gap-8 overflow-x-auto no-scrollbar pt-1"
            role="tablist"
            aria-label="Chocolate flavour categories"
          >
            <button
              id="tab-pralines"
              type="button"
              role="tab"
              aria-selected={activeTab === 'pralines'}
              aria-controls="panel-pralines"
              onClick={() => setActiveTab('pralines')}
              className={`pb-3.5 pt-2 inline-flex items-center text-[15px] whitespace-nowrap border-b-2 -mb-px transition-colors min-h-[44px] cursor-pointer ${
                activeTab === 'pralines'
                  ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                  : 'border-transparent text-[#5C463E] hover:text-[#2F140D]'
              } ${FOCUS_RING}`}
            >
              <span className="tabular-price">Pralines ({pralineTabCount})</span>
            </button>

            <button
              id="tab-nama"
              type="button"
              role="tab"
              aria-selected={activeTab === 'nama'}
              aria-controls="panel-nama"
              onClick={() => setActiveTab('nama')}
              className={`pb-3.5 pt-2 inline-flex items-center text-[15px] whitespace-nowrap border-b-2 -mb-px transition-colors min-h-[44px] cursor-pointer ${
                activeTab === 'nama'
                  ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                  : 'border-transparent text-[#5C463E] hover:text-[#2F140D]'
              } ${FOCUS_RING}`}
            >
              <span className="tabular-price">Nama Chocolate ({namaTabCount})</span>
            </button>

            <button
              id="tab-mendiants"
              type="button"
              role="tab"
              aria-selected={activeTab === 'mendiants'}
              aria-controls="panel-mendiants"
              onClick={() => setActiveTab('mendiants')}
              className={`pb-3.5 pt-2 inline-flex items-center text-[15px] whitespace-nowrap border-b-2 -mb-px transition-colors min-h-[44px] cursor-pointer ${
                activeTab === 'mendiants'
                  ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                  : 'border-transparent text-[#5C463E] hover:text-[#2F140D]'
              } ${FOCUS_RING}`}
            >
              <span className="tabular-price">Mendiants ({mendiantTabCount})</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Tab Panels */}
      <section className="bg-white py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
          {/* Calm Sub-Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-8">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {activeTab === 'pralines' && (
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Filter pralines by style"
                >
                  {(
                    [
                      {
                        id: 'all',
                        label: `All (${loading ? 23 : baseFilteredPralines.length})`,
                      },
                      {
                        id: 'art',
                        label: `Hand-Painted (${loading ? 15 : artFilteredCount})`,
                      },
                      {
                        id: 'passion',
                        label: `Classic (${loading ? 8 : passionFilteredCount})`,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = pralineStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPralineStyle(opt.id)}
                        className={`px-3.5 h-[38px] rounded-[2px] text-[14px] tabular-price transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#2F140D] text-white font-medium'
                            : 'bg-[#F3F2F0] text-[#5C463E] hover:bg-[#E6DED3] hover:text-[#2F140D]'
                        } ${FOCUS_RING}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="text-[14.5px] text-[#5C463E]">
                Showing{' '}
                <span className="tabular-price font-semibold text-[#2F140D]">
                  {activeTab === 'pralines'
                    ? visiblePralines.length
                    : activeTab === 'nama'
                    ? visibleNama.length
                    : visibleMendiants.length}
                </span>{' '}
                {activeTab === 'pralines'
                  ? visiblePralines.length === 1
                    ? 'praline'
                    : 'pralines'
                  : activeTab === 'nama'
                  ? visibleNama.length === 1
                    ? 'Nama flavour'
                    : 'Nama flavours'
                  : visibleMendiants.length === 1
                  ? 'Mendiant coin'
                  : 'Mendiant coins'}
                {activeTab === 'pralines' && shapeFilter !== 'all'
                  ? `, ${SHAPE_LABELS[shapeFilter] || shapeFilter}`
                  : ''}
                {activeExcludeLabels.length > 0 ? `, ${activeExcludeLabels.join(', ')}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {activeTab !== 'mendiants' && (
                <div
                  className="inline-flex rounded-[2px] bg-[#F3F2F0] p-0.5"
                  role="group"
                  aria-label="Chocolate view mode"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'whole'}
                    onClick={() => setViewMode('whole')}
                    className={`px-3.5 h-[36px] rounded-[2px] text-[13.5px] transition-colors cursor-pointer ${
                      viewMode === 'whole'
                        ? 'bg-white text-[#2F140D] font-medium shadow-xs'
                        : 'text-[#5C463E] hover:text-[#2F140D]'
                    } ${FOCUS_RING}`}
                  >
                    Whole
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'cut'}
                    onClick={() => setViewMode('cut')}
                    className={`px-3.5 h-[36px] rounded-[2px] text-[13.5px] transition-colors cursor-pointer ${
                      viewMode === 'cut'
                        ? 'bg-white text-[#2F140D] font-medium shadow-xs'
                        : 'text-[#5C463E] hover:text-[#2F140D]'
                    } ${FOCUS_RING}`}
                  >
                    Inside Cut
                  </button>
                </div>
              )}

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className={`inline-flex items-center min-h-[40px] text-[14.5px] font-medium text-[#6B232D] underline underline-offset-4 hover:text-[#2F140D] cursor-pointer rounded-sm ${FOCUS_RING}`}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* PRALINES TAB */}
          {activeTab === 'pralines' && (
            <div id="panel-pralines" role="tabpanel" aria-labelledby="tab-pralines">
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-14">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <div key={i} className="space-y-4">
                      <div className="aspect-square rounded-[2px] bg-[#F3F2F0] animate-pulse" />
                      <div className="h-6 w-2/3 bg-[#F3F2F0] rounded-sm animate-pulse" />
                      <div className="h-4 w-full bg-[#F3F2F0] rounded-sm animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : visiblePralines.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <h2 className="font-display text-[32px] font-normal text-[#2F140D]">
                    No pralines match your selection
                  </h2>
                  <p className="text-[15.5px] text-[#5C463E] max-w-md mx-auto">
                    Clear your search or dietary filters to view all hand-painted and classic
                    pralines.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className={`px-6 h-[46px] rounded-[2px] bg-[#F3F2F0] hover:bg-[#E6DED3] text-[15px] font-medium text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                    >
                      Show All Pralines
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onMouseLeave={handleCardLeave}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-14"
                >
                  {visiblePralines.map((sku) => {
                    const profile = getTastingProfile(sku.id);
                    const meta = getIngredientMeta(flavourProfiles, 'praline', sku.id);
                    const displayName = cleanCopy(sku.name);
                    const tasteNote = cleanCopy(
                      meta?.desc || profile?.shortNote || sku.description
                    );
                    const keyIngredients = meta?.keyIngredients?.join(', ');
                    const flags: IngredientFlags = meta?.flags ?? {
                      nuts: Boolean(sku.nuts),
                      alcohol: Boolean(sku.alcohol),
                      dairy: true,
                      gluten: false,
                      fruit: false,
                      coffee: false,
                    };
                    const remaining = sku.available - (cartSkuUsage[sku.id] || 0);
                    const inStock = remaining > 0;
                    const showCutPrimary = viewMode === 'cut';

                    return (
                      <Link
                        key={sku.id}
                        to={`/flavours/praline/${sku.id}`}
                        aria-label={`View details for ${displayName}`}
                        onMouseEnter={handleCardEnter}
                        onMouseMove={handleCardMove}
                        onMouseLeave={handleCardLeave}
                        className={`group flex flex-col h-full rounded-[2px] [@media(hover:hover)_and_(pointer:fine)]:cursor-none ${FOCUS_RING}`}
                      >
                        <article className="flex flex-col h-full">
                          <div className="aspect-square rounded-[2px] overflow-hidden bg-[#F3F2F0] relative flex items-center justify-center p-6">
                            <img
                              src={`/assets/Praline/34/${sku.id}.png`}
                              alt={displayName}
                              draggable={false}
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.dataset.fallbackApplied) {
                                  img.dataset.fallbackApplied = '1';
                                  img.src = `/assets/pralines/${sku.id}.png`;
                                }
                              }}
                              className={`w-[84%] h-[84%] object-contain mix-blend-multiply transition-all duration-300 ease-out ${
                                inStock ? '' : 'opacity-55 grayscale-[25%]'
                              } ${
                                showCutPrimary
                                  ? 'opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100'
                                  : 'opacity-100 group-hover:opacity-0 group-hover:scale-95'
                              }`}
                            />
                            <img
                              src={`/assets/Praline/cut/${sku.id}.png`}
                              alt=""
                              aria-hidden="true"
                              draggable={false}
                              className={`absolute inset-0 m-auto w-[84%] h-[84%] object-contain mix-blend-multiply transition-all duration-300 ease-out ${
                                inStock ? '' : 'opacity-55 grayscale-[25%]'
                              } ${
                                showCutPrimary
                                  ? 'opacity-100 group-hover:opacity-0'
                                  : 'opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100'
                              }`}
                            />
                          </div>

                          <div className="pt-4 flex-1 flex flex-col">
                            <div className="flex items-center justify-between gap-2 text-[13.5px] text-[#5C463E]">
                              <span>{getShapeLabel(sku.shape)}</span>
                              {sku.isBestSeller && (
                                <span className="inline-flex items-center gap-1 text-gold-rule font-semibold whitespace-nowrap">
                                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                  Best Seller
                                </span>
                              )}
                            </div>

                            <h2 className="mt-1 font-display text-[26px] sm:text-[28px] font-normal leading-[1.15] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                              {displayName}
                            </h2>

                            <p className="mt-2 text-[14.5px] leading-[1.58] text-[#5C463E]">
                              {tasteNote}
                            </p>

                            {keyIngredients && (
                              <p className="mt-2 text-[13px] leading-[1.5] text-[#5C463E]/90">
                                {keyIngredients}
                              </p>
                            )}

                            <div className="pt-4 mt-auto">
                              <div className="pt-3.5 border-t border-[#E6DED3] flex flex-wrap items-center justify-between gap-2">
                                <IngredientSymbolsRow flags={flags} />
                                {!inStock && (
                                  <span className="inline-flex items-center gap-2 text-[13.5px] text-[#2F140D]">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 bg-danger"
                                      aria-hidden="true"
                                    />
                                    Out of stock today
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
          )}

          {/* NAMA CHOCOLATE TAB */}
          {activeTab === 'nama' && (
            <div id="panel-nama" role="tabpanel" aria-labelledby="tab-nama">
              {visibleNama.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <h2 className="font-display text-[32px] font-normal text-[#2F140D]">
                    No Nama flavours match your selection
                  </h2>
                  <p className="text-[15.5px] text-[#5C463E] max-w-md mx-auto">
                    Clear your search or dietary filters to view all Nama ganache flavours.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className={`px-6 h-[46px] rounded-[2px] bg-[#F3F2F0] hover:bg-[#E6DED3] text-[15px] font-medium text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                    >
                      Show All Nama Flavours
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onMouseLeave={handleCardLeave}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-14"
                >
                  {visibleNama.map((fl) => {
                    const meta = fl;
                    const flags: IngredientFlags = meta.flags;
                    const stockSkuId = fl.skuId || '';
                    const stockSku = stockSkuId ? skusById[stockSkuId] : undefined;
                    const remaining = stockSku
                      ? stockSku.available - (cartSkuUsage[stockSkuId] || 0)
                      : 0;
                    const inStock = loading ? true : remaining > 0;
                    const showCutPrimary = viewMode === 'cut';
                    const priceNote = NAMA_PRICE_NOTE[fl.id] ?? null;

                    return (
                      <Link
                        key={fl.key}
                        to={`/flavours/nama/${fl.id}`}
                        aria-label={`View details for ${fl.name}`}
                        onMouseEnter={handleCardEnter}
                        onMouseMove={handleCardMove}
                        onMouseLeave={handleCardLeave}
                        className={`group flex flex-col h-full rounded-[2px] [@media(hover:hover)_and_(pointer:fine)]:cursor-none ${FOCUS_RING}`}
                      >
                        <article className="flex flex-col h-full">
                          <div className="aspect-square rounded-[2px] overflow-hidden bg-[#F3F2F0] relative flex items-center justify-center p-6">
                            <img
                              src={`/assets/Nama/34/${fl.id}.png`}
                              alt={fl.name}
                              draggable={false}
                              className={`w-[84%] h-[84%] object-contain mix-blend-multiply transition-all duration-300 ease-out ${
                                inStock ? '' : 'opacity-55 grayscale-[25%]'
                              } ${
                                showCutPrimary
                                  ? 'opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100'
                                  : 'opacity-100 group-hover:opacity-0 group-hover:scale-95'
                              }`}
                            />
                            <img
                              src={`/assets/Nama/cut/${fl.id}.png`}
                              alt=""
                              aria-hidden="true"
                              draggable={false}
                              className={`absolute inset-0 m-auto w-[84%] h-[84%] object-contain mix-blend-multiply transition-all duration-300 ease-out ${
                                inStock ? '' : 'opacity-55 grayscale-[25%]'
                              } ${
                                showCutPrimary
                                  ? 'opacity-100 group-hover:opacity-0'
                                  : 'opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100'
                              }`}
                            />
                          </div>

                          <div className="pt-4 flex-1 flex flex-col">
                            <div className="flex items-center justify-between gap-2 text-[13.5px] text-[#5C463E]">
                              <span>Fresh Ganache Cubes</span>
                              {priceNote && (
                                <span className="tabular-price font-semibold text-[#6B232D] whitespace-nowrap">
                                  {priceNote}
                                </span>
                              )}
                            </div>

                            <h2 className="mt-1 font-display text-[26px] sm:text-[28px] font-normal leading-[1.15] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                              {fl.name}
                            </h2>

                            <p className="mt-2 text-[14.5px] leading-[1.58] text-[#5C463E]">
                              {meta.desc}
                            </p>

                            {meta.keyIngredients.length > 0 && (
                              <p className="mt-2 text-[13px] leading-[1.5] text-[#5C463E]/90">
                                {meta.keyIngredients.join(', ')}
                              </p>
                            )}

                            <div className="pt-4 mt-auto">
                              <div className="pt-3.5 border-t border-[#E6DED3] flex flex-wrap items-center justify-between gap-2">
                                <IngredientSymbolsRow flags={flags} />
                                {!inStock && (
                                  <span className="inline-flex items-center gap-2 text-[13.5px] text-[#2F140D]">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 bg-danger"
                                      aria-hidden="true"
                                    />
                                    Out of stock today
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
          )}

          {/* MENDIANTS TAB */}
          {activeTab === 'mendiants' && (
            <div id="panel-mendiants" role="tabpanel" aria-labelledby="tab-mendiants">
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-14">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="space-y-4">
                      <div className="aspect-square rounded-[2px] bg-[#F3F2F0] animate-pulse" />
                      <div className="h-6 w-2/3 bg-[#F3F2F0] rounded-sm animate-pulse" />
                      <div className="h-4 w-full bg-[#F3F2F0] rounded-sm animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : visibleMendiants.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <h2 className="font-display text-[32px] font-normal text-[#2F140D]">
                    No Mendiant coins match your selection
                  </h2>
                  <p className="text-[15.5px] text-[#5C463E] max-w-md mx-auto">
                    Clear your search or dietary filters to view all topped Mendiant coins.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className={`px-6 h-[46px] rounded-[2px] bg-[#F3F2F0] hover:bg-[#E6DED3] text-[15px] font-medium text-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                    >
                      Show All Mendiant Coins
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onMouseLeave={handleCardLeave}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-14"
                >
                  {visibleMendiants.map((sku) => {
                    const meta = getIngredientMeta(flavourProfiles, 'mendiant', sku.id);
                    const profile = getTastingProfile(sku.id);
                    const displayName = cleanCopy(sku.name);
                    const tasteNote =
                      cleanCopy(meta?.desc || profile?.shortNote || sku.description) ||
                      'Hand-tempered chocolate coin finished with fruit and toppings.';
                    const flags: IngredientFlags = meta?.flags ?? {
                      nuts: Boolean(sku.nuts),
                      alcohol: Boolean(sku.alcohol),
                      dairy: false,
                      gluten: false,
                      fruit: false,
                      coffee: false,
                    };
                    const remaining = sku.available - (cartSkuUsage[sku.id] || 0);
                    const inStock = remaining > 0;
                    const imageSrc =
                      MENDIANT_IMAGE_BY_ID[sku.id] || '/assets/Mendiant/34/mendiant-dark-orange.png';

                    return (
                      <Link
                        key={sku.id}
                        to={`/flavours/mendiant/${sku.id}`}
                        aria-label={`View details for ${displayName}`}
                        onMouseEnter={handleCardEnter}
                        onMouseMove={handleCardMove}
                        onMouseLeave={handleCardLeave}
                        className={`group flex flex-col h-full rounded-[2px] [@media(hover:hover)_and_(pointer:fine)]:cursor-none ${FOCUS_RING}`}
                      >
                        <article className="flex flex-col h-full">
                          <div className="aspect-square rounded-[2px] overflow-hidden bg-[#F3F2F0] flex items-center justify-center p-6">
                            <img
                              src={imageSrc}
                              alt={displayName}
                              draggable={false}
                              className={`w-[84%] h-[84%] object-contain mix-blend-multiply transition-transform duration-500 ease-out group-hover:scale-[1.04] ${
                                inStock ? '' : 'opacity-55 grayscale-[25%]'
                              }`}
                            />
                          </div>

                          <div className="pt-4 flex-1 flex flex-col">
                            <div className="flex items-center justify-between gap-2 text-[13.5px] text-[#5C463E]">
                              <span>{MENDIANT_BASE_LABELS[sku.id] || 'Chocolate Coin'}</span>
                              {sku.isBestSeller && (
                                <span className="inline-flex items-center gap-1 text-gold-rule font-semibold whitespace-nowrap">
                                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                  Best Seller
                                </span>
                              )}
                            </div>

                            <h2 className="mt-1 font-display text-[26px] sm:text-[28px] font-normal leading-[1.15] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                              {displayName}
                            </h2>

                            <p className="mt-2 text-[14.5px] leading-[1.58] text-[#5C463E]">
                              {tasteNote}
                            </p>

                            {meta?.keyIngredients && (
                              <p className="mt-2 text-[13px] leading-[1.5] text-[#5C463E]/90">
                                {meta.keyIngredients.join(', ')}
                              </p>
                            )}

                            <div className="pt-4 mt-auto">
                              <div className="pt-3.5 border-t border-[#E6DED3] flex flex-wrap items-center justify-between gap-2">
                                <IngredientSymbolsRow flags={flags} />
                                {!inStock && (
                                  <span className="inline-flex items-center gap-2 text-[13.5px] text-[#2F140D]">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 bg-danger"
                                      aria-hidden="true"
                                    />
                                    Out of stock today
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
          )}
        </div>
      </section>

      {/* Custom Flavour & Ingredient Request */}
      <BespokeContactBand
        title="Looking for a custom flavour or ingredient?"
        descriptionPrefix="Our chocolatiers can craft tailored fillings, dietary adjustments, or custom chocolate designs for special orders. Reach us on WhatsApp at"
        buttonLabel="Contact Us on WhatsApp"
        prefillMessage="Hello Louis-Aline Chocolatier, I would like to ask about custom chocolate flavours or special ingredients."
        storePhone={data?.store.phone}
        whatsappDigits={data?.store.whatsapp}
      />

      {/* Calm Invitation to Build a Box */}
      <section className="bg-[#F3F2F0] py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="font-display text-[34px] sm:text-[42px] font-normal leading-[1.15] text-[#2F140D]">
              Ready to pack your own gift box?
            </h2>
            <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#5C463E]">
              Choose your box size, place your favourite flavours inside, and add a personal gift
              note.
            </p>
          </div>

          <Link
            to="/customize"
            className={`inline-flex items-center justify-center px-7 h-[48px] rounded-[2px] bg-[#2F140D] hover:bg-[#431E14] text-white font-display text-[19px] font-normal whitespace-nowrap transition-colors ${FOCUS_RING}`}
          >
            Build Your Box
          </Link>
        </div>
      </section>

      {/* Cocoa bean "Details" following cursor for Flavour Guide cards */}
      <CocoaBeanCursor ref={cursorRef} label="Details" />
    </div>
  );
}
