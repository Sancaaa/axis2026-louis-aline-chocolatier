import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import gsap from 'gsap';
import { Swiper, SwiperSlide } from 'swiper/react';
import type { Swiper as SwiperInstance } from 'swiper';
import { A11y, FreeMode, Keyboard, Thumbs } from 'swiper/modules';
import 'swiper/css';
import 'swiper/css/free-mode';
import 'swiper/css/thumbs';
import { useStorefront } from '../../context/StorefrontContext';
import { useCart } from '../../context/CartContext';
import { getTastingProfile } from '../../data/tastingNotes';
import {
  getIngredientIcon,
  getIngredientMeta,
  INGREDIENT_FILTERS,
  ingredientGroupFromCategory,
  type IngredientFlags,
} from '../../data/chocolateIngredients';
import type { FlavourProfileItem } from '../../types';

type DetailCategory = 'praline' | 'nama' | 'mendiant';

interface GallerySlide {
  src: string;
  label: string;
  fallbackSrc?: string;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2';

const SHAPE_LABELS: Record<string, string> = {
  leaf: 'Leaf',
  heart: 'Heart',
  round: 'Round',
  square: 'Square',
  pyramid: 'Pyramid',
};

const MENDIANT_BASE_LABELS: Record<string, string> = {
  'mendiant-dark': 'Dark Chocolate',
  'mendiant-milk': 'Milk Chocolate',
  'mendiant-white': 'White Chocolate',
  'mendiant-matcha': 'Matcha Chocolate',
  'mendiant-ruby': 'Ruby Chocolate',
};

const MENDIANT_GALLERIES: Record<string, GallerySlide[]> = {
  'mendiant-dark': [
    { src: '/assets/Mendiant/34/mendiant-dark-orange.png', label: 'Three-quarter view' },
    { src: '/assets/Mendiant/top/mendiant-dark-orange.png', label: 'Top view' },
  ],
  'mendiant-milk': [
    { src: '/assets/Mendiant/34/mendiant-dark-fig.png', label: 'Three-quarter view' },
    { src: '/assets/Mendiant/top/mendiant-dark-mixed-nuts.png', label: 'Top view' },
  ],
  'mendiant-white': [
    { src: '/assets/Mendiant/34/mendiant-white-wreath.png', label: 'Three-quarter view' },
    { src: '/assets/Mendiant/top/mendiant-white-wreath.png', label: 'Top view' },
    { src: '/assets/Mendiant/34/mendiant-white-orange.png', label: 'Citrus wreath view' },
  ],
  'mendiant-matcha': [
    { src: '/assets/Mendiant/34/mendiant-matcha.png', label: 'Three-quarter view' },
    { src: '/assets/Mendiant/top/mendiant-matcha.png', label: 'Top view' },
  ],
  'mendiant-ruby': [
    { src: '/assets/Mendiant/34/mendiant-ruby.png', label: 'Three-quarter view' },
    { src: '/assets/Mendiant/top/mendiant-strawberry.png', label: 'Top view' },
  ],
};

const NAMA_PRICE_NOTE: Record<string, string | null> = {
  'raw-dark': null,
  matcha: null,
  'salted-caramel': null,
  hazelnut: null,
  coffee: null,
  cognac: '+Rp 50.000',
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

function inferCategoryFromId(
  id: string | undefined,
  profiles: FlavourProfileItem[]
): DetailCategory | null {
  if (!id) return null;
  const match = profiles.find((item) => item.id === id);
  if (!match) return null;
  return ingredientGroupFromCategory(match.category);
}

function buildGallery(category: DetailCategory, id: string): GallerySlide[] {
  if (category === 'praline') {
    return [
      {
        src: `/assets/Praline/34/${id}.png`,
        label: 'Three-quarter view',
        fallbackSrc: `/assets/pralines/${id}.png`,
      },
      { src: `/assets/Praline/cut/${id}.png`, label: 'Inside cut view' },
      { src: `/assets/Praline/side/${id}.png`, label: 'Side profile' },
      { src: `/assets/Praline/top/${id}.png`, label: 'Top view' },
    ];
  }
  if (category === 'nama') {
    return [
      { src: `/assets/Nama/34/${id}.png`, label: 'Three-quarter cube' },
      { src: `/assets/Nama/cut/${id}.png`, label: 'Inside cut view' },
      { src: `/assets/Nama/top/${id}.png`, label: 'Top view' },
    ];
  }
  return (
    MENDIANT_GALLERIES[id] || [
      { src: '/assets/Mendiant/34/mendiant-dark-orange.png', label: 'Three-quarter view' },
    ]
  );
}

function siblingThumbnail(category: DetailCategory, id: string): string {
  if (category === 'praline') return `/assets/Praline/34/${id}.png`;
  if (category === 'nama') return `/assets/Nama/34/${id}.png`;
  return (MENDIANT_GALLERIES[id]?.[0]?.src) || '/assets/Mendiant/34/mendiant-dark-orange.png';
}

export function FlavourDetailPage() {
  const { category: rawCategory, id: rawId } = useParams<{ category?: string; id?: string }>();
  const { skusById, loading, flavourProfiles } = useStorefront();
  const { cartSkuUsage } = useCart();

  const resolvedCategory: DetailCategory | null =
    rawCategory === 'praline' || rawCategory === 'nama' || rawCategory === 'mendiant'
      ? rawCategory
      : inferCategoryFromId(rawId, flavourProfiles);

  const id = rawId || '';
  const sku = id ? skusById[id] : undefined;
  const meta = resolvedCategory && id ? getIngredientMeta(flavourProfiles, resolvedCategory, id) : undefined;
  const pralineProfile = resolvedCategory === 'praline' && id ? getTastingProfile(id) : undefined;

  const isFound = Boolean(resolvedCategory && (meta || sku || pralineProfile));

  const mainSwiperRef = useRef<SwiperInstance | null>(null);
  const [thumbsSwiper, setThumbsSwiper] = useState<SwiperInstance | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const infoColRef = useRef<HTMLDivElement | null>(null);
  const routeKey = `${resolvedCategory ?? ''}:${id}`;
  const prevRouteKeyRef = useRef(routeKey);

  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      setActiveIndex(0);
      setThumbsSwiper(null);
    }
  }, [routeKey]);

  useEffect(() => {
    if (!isFound) return;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const words = infoColRef.current?.querySelectorAll('[data-detail-word]');
        if (words?.length) {
          gsap.fromTo(
            words,
            { opacity: 0, scale: 1.14, y: 10, filter: 'blur(8px)' },
            {
              opacity: 1,
              scale: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.7,
              stagger: 0.07,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
            }
          );
        }
        const reveals = infoColRef.current?.querySelectorAll('[data-detail-reveal]');
        if (reveals?.length) {
          gsap.fromTo(
            reveals,
            { opacity: 0, y: 14, filter: 'blur(4px)' },
            {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.65,
              stagger: 0.06,
              delay: 0.1,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
            }
          );
        }
      });
    }, infoColRef);

    return () => ctx.revert();
  }, [resolvedCategory, id, isFound]);

  const gallery = useMemo(() => {
    if (!resolvedCategory || !id) return [];
    return buildGallery(resolvedCategory, id);
  }, [resolvedCategory, id]);

  const siblingFlavours = useMemo(() => {
    if (!resolvedCategory || !id) return [];
    const pool = flavourProfiles.filter((item) => {
      if (meta && item.key === meta.key) return false;
      if (!meta && item.id === id && ingredientGroupFromCategory(item.category) === resolvedCategory) return false;
      return ingredientGroupFromCategory(item.category) === resolvedCategory;
    });
    return pool.slice(0, 3);
  }, [resolvedCategory, id, flavourProfiles, meta]);

  if (!isFound && !loading) {
    return (
      <div className="bg-white min-h-[70dvh] flex items-center justify-center px-6 py-20">
        <div className="max-w-md text-center space-y-5">
          <h1 className="font-display text-[42px] font-normal leading-[1.1] text-[#2F140D]">
            Flavour Not Found
          </h1>
          <p className="text-[15.5px] leading-[1.6] text-[#5C463E]">
            The chocolate flavour you selected could not be found. Browse all handcrafted
            pralines, Nama ganache, and Mendiants in our Flavour Guide.
          </p>
          <div className="pt-2">
            <Link
              to="/flavours"
              className={`inline-flex items-center justify-center px-7 h-[48px] rounded-[2px] bg-[#2F140D] hover:bg-[#431E14] text-white font-display text-[19px] font-normal transition-colors ${FOCUS_RING}`}
            >
              Back to Flavour Guide
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displayName = cleanCopy(meta?.name || sku?.name || id);
  const nameWords = displayName.split(' ');
  const subtitle =
    resolvedCategory === 'praline'
      ? sku?.shape
        ? SHAPE_LABELS[sku.shape] || `${sku.shape.charAt(0).toUpperCase()}${sku.shape.slice(1)}`
        : pralineProfile?.line === 'passion'
          ? 'Classic Praline'
          : 'Artisan Praline'
      : resolvedCategory === 'nama'
        ? 'Fresh Ganache Cubes'
        : MENDIANT_BASE_LABELS[id] || 'Chocolate Coin';

  const description = cleanCopy(
    meta?.desc || pralineProfile?.shortNote || sku?.description || ''
  );

  const keyIngredients = meta?.keyIngredients || [];
  const flags: IngredientFlags = meta?.flags ?? {
    nuts: Boolean(sku?.nuts),
    alcohol: Boolean(sku?.alcohol),
    dairy: resolvedCategory !== 'mendiant',
    gluten: false,
    fruit: false,
    coffee: false,
  };
  const activeFlags = INGREDIENT_FILTERS.filter((f) => flags[f.key]);

  const stockSkuId = resolvedCategory === 'nama' ? meta?.skuId || id : id;
  const stockTarget = skusById[stockSkuId];
  const remaining = stockTarget
    ? stockTarget.available - (cartSkuUsage[stockSkuId] || 0)
    : 1;
  const outOfStock = !loading && Boolean(stockTarget) && remaining <= 0;

  const customizeTo =
    resolvedCategory === 'nama'
      ? '/customize?type=nama'
      : resolvedCategory === 'mendiant'
        ? '/customize?type=mendiants'
        : `/customize?flavour=${id}`;

  const tastingSpecs: Array<{ label: string; value: string }> =
    resolvedCategory === 'praline' && pralineProfile
      ? [
          { label: 'Shell', value: cleanCopy(pralineProfile.shell) },
          { label: 'Interior', value: cleanCopy(pralineProfile.interior) },
          { label: 'Finish', value: cleanCopy(pralineProfile.finish) },
        ]
      : resolvedCategory === 'nama'
        ? [
            {
              label: 'Texture',
              value: 'Soft-set fresh cream and butter ganache dusted by hand before packing.',
            },
            {
              label: 'Serving',
              value: 'Keep chilled at 16 to 18 degrees Celsius and rest 10 minutes before serving.',
            },
            { label: 'Best Enjoyed', value: 'Within 1 week for peak silky melt.' },
          ]
        : [
            {
              label: 'Chocolate Base',
              value: MENDIANT_BASE_LABELS[id] || 'Hand-tempered chocolate coin.',
            },
            {
              label: 'Toppings',
              value: keyIngredients.slice(1).join(', ') || 'Roasted nuts, dried fruit, and seeds.',
            },
            {
              label: 'Best Enjoyed',
              value: 'Within 2 weeks stored cool between 16 and 18 degrees Celsius.',
            },
          ];

  const priceNote = resolvedCategory === 'nama' ? NAMA_PRICE_NOTE[id] ?? null : null;
  const safeThumbs = thumbsSwiper && !thumbsSwiper.destroyed ? thumbsSwiper : null;

  return (
    <div className="bg-white text-[#2F140D]">
      <div className="flex flex-col lg:flex-row">
        {/* Left Fixed/Sticky Gallery Panel */}
        <section
          aria-label={`${displayName} photo gallery`}
          className="w-full lg:w-1/2 bg-[#F7F6F4] lg:sticky lg:top-[77px] lg:h-[calc(100dvh-77px)] lg:self-start flex flex-col items-center justify-center px-6 sm:px-10 lg:px-12 py-10 sm:py-12"
        >
          <div className="w-full max-w-[340px] sm:max-w-[390px] xl:max-w-[420px]">
            {/* Main Showcase White Card */}
            <div className="relative aspect-square w-full bg-white overflow-hidden">
              <Swiper
                key={`main-${resolvedCategory}-${id}`}
                modules={[A11y, Keyboard, Thumbs]}
                thumbs={{ swiper: safeThumbs }}
                keyboard={{ enabled: true }}
                slidesPerView={1}
                onSwiper={(swiper) => {
                  mainSwiperRef.current = swiper;
                }}
                onSlideChange={(swiper) => setActiveIndex(swiper.activeIndex)}
                className="w-full h-full"
              >
                {gallery.map((slide, idx) => (
                  <SwiperSlide
                    key={`${slide.src}-${idx}`}
                    className="!h-full !flex items-center justify-center bg-white"
                  >
                    <div className="w-full h-full flex items-center justify-center p-4 sm:p-5">
                      <img
                        src={slide.src}
                        alt={`${displayName}, ${slide.label}`}
                        draggable={false}
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (slide.fallbackSrc && !img.dataset.fallbackApplied) {
                            img.dataset.fallbackApplied = '1';
                            img.src = slide.fallbackSrc;
                          }
                        }}
                        className="w-[88%] h-[88%] object-contain select-none"
                      />
                    </div>
                  </SwiperSlide>
                ))}
              </Swiper>

              {gallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    disabled={activeIndex <= 0}
                    onClick={() => mainSwiperRef.current?.slidePrev()}
                    className={`absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#2F140D] border border-[#E6DED3] flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-default cursor-pointer ${FOCUS_RING}`}
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    disabled={activeIndex >= gallery.length - 1}
                    onClick={() => mainSwiperRef.current?.slideNext()}
                    className={`absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#2F140D] border border-[#E6DED3] flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-default cursor-pointer ${FOCUS_RING}`}
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {/* Thumbnail Carousel */}
            {gallery.length > 1 && (
              <div className="mt-5 sm:mt-6 flex justify-center">
                <Swiper
                  key={`thumbs-${resolvedCategory}-${id}`}
                  modules={[A11y, FreeMode, Thumbs]}
                  onSwiper={setThumbsSwiper}
                  slidesPerView="auto"
                  spaceBetween={12}
                  freeMode
                  watchSlidesProgress
                  centerInsufficientSlides
                  preventClicks={false}
                  preventClicksPropagation={false}
                  className="!w-full"
                >
                  {gallery.map((slide, idx) => {
                    const isActive = activeIndex === idx;
                    return (
                      <SwiperSlide
                        key={`thumb-${slide.src}-${idx}`}
                        className="!w-[64px] sm:!w-[74px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            mainSwiperRef.current?.slideTo(idx);
                            setActiveIndex(idx);
                          }}
                          aria-label={`Show ${slide.label}`}
                          aria-pressed={isActive}
                          className={`w-[64px] h-[64px] sm:w-[74px] sm:h-[74px] bg-white p-1.5 flex items-center justify-center border transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#2F140D]'
                              : 'border-transparent hover:border-[#D7CEC4]'
                          } ${FOCUS_RING}`}
                        >
                          <img
                            src={slide.src}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                            className="w-full h-full object-contain select-none"
                          />
                        </button>
                      </SwiperSlide>
                    );
                  })}
                </Swiper>
              </div>
            )}
          </div>
        </section>

        {/* Right Scrollable Information Column */}
        <section
          ref={infoColRef}
          className="w-full lg:w-1/2 bg-white min-h-[calc(100dvh-77px)] flex flex-col"
        >
          <div className="flex-1 px-6 sm:px-12 lg:px-14 xl:px-16 pt-8 sm:pt-12 pb-10">
            <Link
              to="/flavours"
              className={`inline-flex items-center gap-2 text-[14px] text-[#5C463E] hover:text-[#2F140D] transition-colors rounded-sm ${FOCUS_RING}`}
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Flavour Guide</span>
            </Link>

            {/* Title, Subtitle, Description */}
            <div className="mt-7 sm:mt-9">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h1
                  aria-label={displayName}
                  className="font-display text-[44px] sm:text-[54px] lg:text-[62px] font-normal leading-[1.03] tracking-[-0.01em] text-[#2F140D]"
                >
                  {nameWords.map((word, idx) => (
                    <Fragment key={`${word}-${idx}`}>
                      <span
                        data-detail-word
                        aria-hidden="true"
                        className="inline-block will-change-[transform,opacity,filter]"
                      >
                        {word}
                      </span>
                      {idx < nameWords.length - 1 ? ' ' : null}
                    </Fragment>
                  ))}
                </h1>

                {sku?.isBestSeller && (
                  <span className="inline-flex items-center gap-1.5 text-[14px] text-gold-rule font-semibold whitespace-nowrap">
                    <Star className="w-4 h-4 fill-current" aria-hidden="true" />
                    Best Seller
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p
                  data-detail-reveal
                  className="font-display text-[22px] sm:text-[26px] font-normal leading-[1.2] text-[#2F140D]"
                >
                  {subtitle}
                </p>
                {priceNote && (
                  <span className="tabular-price text-[14.5px] font-semibold text-[#6B232D]">
                    {priceNote}
                  </span>
                )}
              </div>

              <p
                data-detail-reveal
                className="mt-4 text-[15.5px] leading-[1.65] text-[#5C463E] max-w-[500px]"
              >
                {description}
              </p>

              {outOfStock && (
                <p className="mt-4 inline-flex items-center gap-2 text-[14px] text-[#6B232D]">
                  <span className="w-2 h-2 rounded-full bg-danger shrink-0" aria-hidden="true" />
                  Out of stock today in the kitchen. Check back soon or pick a similar flavour.
                </p>
              )}
            </div>

            {/* Key Ingredients Grid (matches reference 3-col icon + Cormorant label layout) */}
            {keyIngredients.length > 0 && (
              <div data-detail-reveal className="mt-10 sm:mt-12">
                <h2 className="font-display text-[26px] sm:text-[28px] font-normal leading-[1.2] text-[#2F140D]">
                  Ingredients
                </h2>
                <ul className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-5">
                  {keyIngredients.map((ingredient) => (
                    <li key={ingredient} className="flex items-center gap-3">
                      <img
                        src={getIngredientIcon(ingredient)}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        className="w-7 h-7 object-contain shrink-0 select-none"
                      />
                      <span className="font-display text-[17px] sm:text-[18.5px] font-normal leading-[1.2] text-[#2F140D]">
                        {ingredient}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Tasting & Care Notes */}
            <div data-detail-reveal className="mt-12 pt-8 border-t border-[#E6DED3] space-y-5">
              <h2 className="font-display text-[26px] sm:text-[28px] font-normal leading-[1.2] text-[#2F140D]">
                Tasting &amp; Care Notes
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {tastingSpecs.map((spec) => (
                  <div key={spec.label} className="space-y-1">
                    <dt className="text-[13px] font-medium uppercase tracking-[0.06em] text-[#5C463E]">
                      {spec.label}
                    </dt>
                    <dd className="text-[14.5px] leading-[1.58] text-[#2F140D]">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Allergens & Dietary Notes */}
            <div data-detail-reveal className="mt-10 pt-8 border-t border-[#E6DED3] space-y-4">
              <h2 className="font-display text-[26px] sm:text-[28px] font-normal leading-[1.2] text-[#2F140D]">
                Dietary &amp; Allergens
              </h2>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                {activeFlags.length > 0 ? (
                  activeFlags.map((flag) => (
                    <span
                      key={flag.key}
                      className={`inline-flex items-center gap-2 text-[14.5px] ${
                        flag.isMajorAllergen ? 'font-medium text-[#6B232D]' : 'text-[#5C463E]'
                      }`}
                    >
                      <img
                        src={flag.icon}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        className="w-5 h-5 object-contain shrink-0 select-none"
                      />
                      <span>Contains {flag.label.toLowerCase()}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-[14.5px] text-[#5C463E]">
                    Free from major listed allergens.
                  </span>
                )}
              </div>

              <p className="text-[14px] leading-[1.6] text-[#5C463E]">
                {!flags.nuts && !flags.alcohol
                  ? 'Nut-free and alcohol-free recipe.'
                  : !flags.nuts
                    ? 'Nut-free recipe.'
                    : !flags.alcohol
                      ? 'Alcohol-free recipe.'
                      : 'Contains nuts and alcohol.'}{' '}
                Crafted in a kitchen that also handles tree nuts, dairy, and wheat wafer crunch.
              </p>
            </div>

            {/* More in This Collection */}
            {siblingFlavours.length > 0 && (
              <div data-detail-reveal className="mt-10 pt-8 border-t border-[#E6DED3] space-y-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-[26px] sm:text-[28px] font-normal leading-[1.2] text-[#2F140D]">
                    More in This Collection
                  </h2>
                  <Link
                    to="/flavours"
                    className={`text-[14px] text-[#5C463E] underline underline-offset-4 hover:text-[#2F140D] ${FOCUS_RING}`}
                  >
                    View all
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  {siblingFlavours.map((sib) => (
                    <Link
                      key={sib.key}
                      to={`/flavours/${resolvedCategory}/${sib.id}`}
                      className={`group space-y-2 rounded-[2px] ${FOCUS_RING}`}
                    >
                      <div className="aspect-square bg-[#F7F6F4] rounded-[2px] p-4 flex items-center justify-center overflow-hidden">
                        <img
                          src={siblingThumbnail(ingredientGroupFromCategory(sib.category), sib.id)}
                          alt={cleanCopy(sib.name)}
                          draggable={false}
                          className="w-[82%] h-[82%] object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>
                      <p className="font-display text-[18px] leading-[1.2] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                        {cleanCopy(sib.name)}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Full-Width Dark CTA */}
          <div className="sticky bottom-0 z-10 mt-auto bg-white/95 backdrop-blur-xs px-6 sm:px-12 lg:px-14 xl:px-16 py-5 border-t border-[#E6DED3]/70">
            <Link
              to={customizeTo}
              className={`w-full h-[52px] rounded-[2px] bg-[#2F140D] hover:bg-[#431E14] text-white font-display text-[19px] font-normal flex items-center justify-center transition-colors ${FOCUS_RING}`}
            >
              Use In A Box
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
