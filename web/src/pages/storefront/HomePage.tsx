import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Plus, Star } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Swiper, SwiperSlide } from 'swiper/react';
import { A11y, Autoplay, Keyboard } from 'swiper/modules';
import 'swiper/css';
import { useStorefront } from '../../context/StorefrontContext';
import { buildWhatsAppHref, DEFAULT_WHATSAPP_PHONE } from '../../lib/format';
import { CocoaBeanCursor, useCocoaBeanCursor } from '../../components/CocoaBeanCursor';

gsap.registerPlugin(ScrollTrigger);

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2';

interface ShowcaseCollection {
  id: string;
  subHeader: string;
  title: string;
  imageUrl: string;
  imageScaleClass?: string;
  alt: string;
  to: string;
}

const CHOCOLATE_SHOWCASE: ShowcaseCollection[] = [
  {
    id: 'nama',
    subHeader: 'Fresh Ganache',
    title: 'Nama Chocolate Box',
    imageUrl: '/assets/landing-page/preview-product-1.png',
    alt: 'Open dark wood Louis-Aline box filled with five flavours of fresh Nama chocolate cubes',
    to: '/catalog?collection=Nama',
  },
  {
    id: 'mendiants',
    subHeader: 'Toasted Nuts & Fruit',
    title: 'Artisan Mendiants Box',
    imageUrl: '/assets/landing-page/preview-product-2.png',
    alt: 'Open dark wood Louis-Aline box filled with chocolate mendiants topped with candied orange, berries, and roasted nuts',
    to: '/catalog?collection=Mendiants',
  },
  {
    id: 'pralines',
    subHeader: 'Hand-Painted Shells',
    title: 'Art Pralines Box',
    imageUrl: '/assets/landing-page/preview-product-3.png',
    imageScaleClass: 'scale-[1.09]',
    alt: 'Open dark wood Louis-Aline box filled with ten hand-painted Belgian Art Pralines',
    to: '/catalog?collection=Pralines',
  },
];

interface CraftStoryStep {
  id: string;
  title: string;
  copy: string;
  photo: string;
  photoAlt: string;
  icon: string;
  align: 'top' | 'bottom';
}

const CRAFT_STORY_STEPS: CraftStoryStep[] = [
  {
    id: 'craft-1',
    title: "Nature's Finest,\nHandpicked for You",
    copy: 'Every creation begins at the source. We partner with trusted growers to select only the freshest, sun-ripened fruits at their peak flavor, ensuring every bite bursts with natural vibrancy.',
    photo: '/assets/landing-page/preview-step-1.jpg',
    photoAlt: 'Hands holding freshly picked ripe strawberries',
    icon: '/assets/landing-page/step-1.png',
    align: 'top',
  },
  {
    id: 'craft-2',
    title: 'The Purest\nCouverture Chocolate',
    copy: 'Crafted from ethically sourced, single-origin cacao beans, our premium chocolate delivers a rich, velvety melt and a deep, complex flavor profile that lingers long after the last bite.',
    photo: '/assets/landing-page/preview-step-2.jpg',
    photoAlt: 'Chocolate bars resting in rich dark cocoa powder',
    icon: '/assets/landing-page/step-2.png',
    align: 'bottom',
  },
  {
    id: 'craft-3',
    title: 'The Art of\nSlow Craftsmanship',
    copy: 'We believe chocolate making is an art form. Crafted in small batches by passionate artisans, every pour and swirl reflects our commitment to perfection and attention to the smallest detail.',
    photo: '/assets/landing-page/preview-step-3.jpg',
    photoAlt: 'Chocolatier tempering and pouring glossy dark chocolate onto marble',
    icon: '/assets/landing-page/step-3.png',
    align: 'top',
  },
  {
    id: 'craft-4',
    title: 'A Keepsake in\nEvery Box',
    copy: 'From the texture of the box to the final placement of each praline, our custom packaging is thoughtfully designed to express love, gratitude, and elegance before the very first bite is even taken.',
    photo: '/assets/landing-page/preview-step-4.jpg',
    photoAlt: 'Hands placing a heart-shaped praline into an open Louis-Aline wooden gift box',
    icon: '/assets/landing-page/step-4.png',
    align: 'bottom',
  },
];

function CraftStoryCard({ step }: { step: CraftStoryStep }) {
  const lines = step.title.split('\n');

  return (
    <article
      data-craft-card
      className="shrink-0 flex flex-col sm:flex-row sm:items-stretch gap-6 sm:gap-10 lg:gap-14 w-[82vw] max-w-[340px] sm:w-auto sm:max-w-none"
    >
      <div className="w-full sm:w-[320px] md:w-[360px] lg:w-[410px] xl:w-[440px] aspect-[4/5] overflow-hidden bg-[#F3EFE9] shrink-0">
        <img
          src={step.photo}
          alt={step.photoAlt}
          className="w-full h-full object-cover select-none"
          draggable={false}
        />
      </div>

      <div
        className={`w-full sm:w-[290px] md:w-[320px] lg:w-[360px] flex flex-col ${
          step.align === 'top'
            ? 'sm:justify-start sm:pt-6 lg:pt-10'
            : 'sm:justify-end sm:pb-4 lg:pb-8'
        }`}
      >
        <img
          src={step.icon}
          alt=""
          aria-hidden="true"
          data-craft-icon
          className="w-10 h-10 sm:w-12 sm:h-12 object-contain mb-3 sm:mb-4 select-none will-change-[transform,opacity,filter]"
          draggable={false}
        />
        <h3
          aria-label={step.title.replace('\n', ' ')}
          className="font-display text-[28px] sm:text-[32px] lg:text-[38px] font-normal leading-[1.12] text-[#2F140D]"
        >
          {lines.map((line, lineIdx) => {
            const words = line.split(' ');
            return (
              <Fragment key={`${step.id}-line-${lineIdx}`}>
                {words.map((word, wordIdx) => (
                  <Fragment key={`${step.id}-word-${lineIdx}-${wordIdx}`}>
                    <span
                      data-craft-word
                      aria-hidden="true"
                      className="inline-block will-change-[transform,opacity,filter]"
                    >
                      {word}
                    </span>
                    {wordIdx < words.length - 1 ? ' ' : null}
                  </Fragment>
                ))}
                {lineIdx < lines.length - 1 ? <br /> : null}
              </Fragment>
            );
          })}
        </h3>
        <p
          data-craft-desc
          className="mt-3 sm:mt-4 text-[13.5px] sm:text-[14px] lg:text-[14.5px] leading-[1.6] text-[#2F140D]/90 font-light will-change-[transform,opacity,filter]"
        >
          {step.copy}
        </p>
      </div>
    </article>
  );
}

interface ConnoisseurReview {
  id: string;
  name: string;
  quote: string;
  avatar: string;
  rating: number;
}

const CONNOISSEUR_REVIEWS: ConnoisseurReview[] = [
  {
    id: 'rev-1',
    name: 'Raka Mahendra',
    quote: 'Every praline arrived chilled, glossy, and deeply flavourful.',
    avatar: '/assets/landing-page/review-1.png',
    rating: 5,
  },
  {
    id: 'rev-2',
    name: 'Ayu Lestari',
    quote: 'The matcha Nama melts softly with a clean roasted finish.',
    avatar: '/assets/landing-page/review-2.png',
    rating: 5,
  },
  {
    id: 'rev-3',
    name: 'Claire Laurent',
    quote: 'Dark Valrhona and salted caramel taste genuinely handmade.',
    avatar: '/assets/landing-page/review-3.png',
    rating: 5,
  },
  {
    id: 'rev-4',
    name: 'Nadia Santoso',
    quote: 'Candied orange and toasted nuts feel wonderfully balanced.',
    avatar: '/assets/landing-page/review-4.png',
    rating: 5,
  },
  {
    id: 'rev-5',
    name: 'Elena Wijaya',
    quote: 'Our favourite chocolate gift in Bali, always delivered fresh.',
    avatar: '/assets/landing-page/review-5.png',
    rating: 5,
  },
];

const SWIPER_REVIEWS = [
  ...CONNOISSEUR_REVIEWS.map((review) => ({ slideKey: `${review.id}-a`, review })),
  ...CONNOISSEUR_REVIEWS.map((review) => ({ slideKey: `${review.id}-b`, review })),
];

function ReviewPillCard({ review }: { review: ConnoisseurReview }) {
  return (
    <article className="relative w-full max-w-[460px] mx-auto pt-[52px] sm:pt-[62px] lg:pt-[52px] xl:pt-[62px]">
      {/* Cutout portrait standing flush with the bottom edge of the pill */}
      <div className="pointer-events-none select-none absolute left-0 bottom-0 z-10 w-[132px] sm:w-[152px] lg:w-[136px] xl:w-[156px] h-[165px] sm:h-[190px] lg:h-[170px] xl:h-[195px] flex items-end justify-center">
        <img
          src={review.avatar}
          alt={review.name}
          width={720}
          height={900}
          className="max-h-full max-w-full w-auto object-contain object-bottom"
          draggable={false}
        />
      </div>

      {/* Flat #2F140D pill body anchored behind the portrait torso */}
      <div className="relative ml-[60px] sm:ml-[70px] lg:ml-[62px] xl:ml-[74px] min-h-[122px] sm:min-h-[140px] lg:min-h-[134px] xl:min-h-[146px] rounded-r-full rounded-l-[4px] bg-[#2F140D] pl-[74px] sm:pl-[86px] lg:pl-[78px] xl:pl-[88px] pr-7 sm:pr-9 lg:pr-7 xl:pr-10 py-3.5 sm:py-4 flex flex-col justify-center">
        <h3 className="font-display text-[22px] sm:text-[26px] lg:text-[22px] xl:text-[26px] font-normal leading-[1.12] text-white">
          {review.name}
        </h3>
        <p className="mt-1.5 text-[11.5px] sm:text-[12.5px] lg:text-[11.5px] xl:text-[12.5px] leading-[1.48] text-white/90 font-light">
          {review.quote}
        </p>
        <div
          className="mt-2.5 sm:mt-3 flex items-center gap-1"
          aria-label={`${review.rating} out of 5 stars`}
        >
          {Array.from({ length: review.rating }).map((_, idx) => (
            <Star
              key={idx}
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#F5B427] text-[#F5B427]"
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
    </article>
  );
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-allergens',
    question: 'How do I avoid ingredients I am allergic to?',
    answer:
      'Every flavour in Flavour Guide and Build a Box displays small symbols for nuts, dairy, gluten, fruit, coffee, and alcohol. Use the filters on either page to exclude any allergen before placing your order.',
  },
  {
    id: 'faq-storage',
    question: 'How should I store the chocolates and how long do they stay fresh?',
    answer:
      'Keep your chocolates chilled at 16 to 18 degrees Celsius, and let them rest at room temperature for about 10 minutes before serving. Pralines and mendiants are best enjoyed within 2 weeks, while fresh Nama chocolate is best within 1 week.',
  },
  {
    id: 'faq-delivery',
    question: 'How do Bali delivery and self-pickup work?',
    answer:
      'We recommend GoSend Instant for Bali heat, with the distance fare calculated at checkout. You can also choose GoSend Same-Day, Arrange Your Own GoSend at no delivery fee, or Self-Pickup from our kitchen in Padangsambian, Denpasar Barat between 09:00 and 19:00 WITA.',
  },
  {
    id: 'faq-custom',
    question: 'Can I customize a gift box or place an order for a special event?',
    answer:
      'Yes. Ready-stock Praline Boxes, Nama Chocolate, Mendiants, and the 24-piece Mix Hamper can be customized directly from live kitchen stock with a personal gift card note. For custom acrylic toppers or large event orders, please place your order at least 3 days in advance.',
  },
  {
    id: 'faq-track',
    question: 'Can I track or reorder a past purchase without creating an account?',
    answer:
      'Yes, no login is required. Open Track & Reorder, enter your WhatsApp number or order code, and reorder directly into your bag or swap any out-of-stock flavour before checkout.',
  },
];

function AnimatedHeading({ text, className }: { text: string; className: string }) {
  const words = text.split(' ');
  return (
    <h2 data-animate-heading aria-label={text} className={className}>
      {words.map((word, index) => (
        <Fragment key={`${word}-${index}`}>
          <span
            data-heading-word
            aria-hidden="true"
            className="inline-block will-change-[transform,opacity,filter]"
          >
            {word}
          </span>
          {index < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </h2>
  );
}

export function HomePage() {
  const { data } = useStorefront();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const heroBgRef = useRef<HTMLDivElement | null>(null);
  const heroBoxRef = useRef<HTMLDivElement | null>(null);
  const heroBottomRef = useRef<HTMLDivElement | null>(null);
  const heroVeilRef = useRef<HTMLDivElement | null>(null);
  const coverSheetRef = useRef<HTMLDivElement | null>(null);
  const collectionsRef = useRef<HTMLElement | null>(null);
  const craftSectionRef = useRef<HTMLElement | null>(null);
  const craftTrackRef = useRef<HTMLDivElement | null>(null);
  const faqRef = useRef<HTMLElement | null>(null);
  const ctaRef = useRef<HTMLElement | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const storePhone = data?.store.phone || DEFAULT_WHATSAPP_PHONE;
  const deliveryHours = (data?.store.deliveryHours || '09:00 to 19:00 WITA').replace(
    /[\u2013\u2014]/g,
    ' to '
  );
  const bespokeWaHref = buildWhatsAppHref(
    data?.store.whatsapp,
    'Hello Louis-Aline Chocolatier, I would like to discuss a bespoke or large-scale custom chocolate order.'
  );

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
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (heroBoxRef.current) {
          gsap.from(heroBoxRef.current, {
            y: 16,
            opacity: 0,
            duration: 0.7,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          });
        }

        const heroTextTargets = heroBottomRef.current?.querySelectorAll('h1, p');
        if (heroTextTargets?.length) {
          gsap.from(heroTextTargets, {
            y: 16,
            opacity: 0,
            duration: 0.7,
            stagger: 0.08,
            delay: 0,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          });
        }

        if (heroRef.current) {
          ScrollTrigger.create({
            trigger: heroRef.current,
            start: 'top top',
            end: 'bottom top',
            pin: true,
            pinSpacing: false,
            anticipatePin: 1,
          });

          const coverTl = gsap.timeline({
            scrollTrigger: {
              trigger: heroRef.current,
              start: 'top top',
              end: 'bottom top',
              scrub: true,
            },
          });

          if (heroBgRef.current) {
            coverTl.to(heroBgRef.current, { yPercent: 14, scale: 1.08, ease: 'none' }, 0);
          }
          if (heroBoxRef.current) {
            coverTl.to(heroBoxRef.current, { yPercent: -10, scale: 0.94, ease: 'none' }, 0);
          }
          if (heroBottomRef.current) {
            coverTl.to(heroBottomRef.current, { yPercent: -8, ease: 'none' }, 0);
          }
          if (heroVeilRef.current) {
            coverTl.to(heroVeilRef.current, { opacity: 0.45, ease: 'none' }, 0);
          }
        }

        if (craftSectionRef.current && craftTrackRef.current) {
          const track = craftTrackRef.current;
          const getScrollDistance = () => Math.max(0, track.scrollWidth - window.innerWidth);

          const horizontalTween = gsap.to(track, {
            x: () => -getScrollDistance(),
            ease: 'none',
            scrollTrigger: {
              trigger: craftSectionRef.current,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.6,
              invalidateOnRefresh: true,
            },
          });

          const craftCards = track.querySelectorAll<HTMLElement>('[data-craft-card]');
          craftCards.forEach((card, index) => {
            const icon = card.querySelector('[data-craft-icon]');
            const words = card.querySelectorAll('[data-craft-word]');
            const desc = card.querySelector('[data-craft-desc]');

            const cardTl = gsap.timeline({
              scrollTrigger:
                index === 0
                  ? {
                      trigger: craftSectionRef.current,
                      start: 'top 78%',
                      once: true,
                    }
                  : {
                      trigger: card,
                      containerAnimation: horizontalTween,
                      start: 'left 82%',
                      once: true,
                    },
            });

            if (icon) {
              cardTl.fromTo(
                icon,
                { opacity: 0, scale: 0.78, y: 12, filter: 'blur(6px)' },
                {
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  filter: 'blur(0px)',
                  duration: 0.65,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity,filter',
                },
                0
              );
            }

            if (words.length) {
              cardTl.fromTo(
                words,
                { opacity: 0, scale: 1.16, y: 10, filter: 'blur(8px)' },
                {
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  filter: 'blur(0px)',
                  duration: 0.7,
                  stagger: 0.06,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity,filter',
                },
                0.08
              );
            }

            if (desc) {
              cardTl.fromTo(
                desc,
                { opacity: 0, y: 16, filter: 'blur(6px)' },
                {
                  opacity: 1,
                  y: 0,
                  filter: 'blur(0px)',
                  duration: 0.75,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity,filter',
                },
                0.2
              );
            }
          });
        }

        const headings = pageRef.current?.querySelectorAll('[data-animate-heading]');
        headings?.forEach((heading) => {
          const words = heading.querySelectorAll('[data-heading-word]');
          if (!words.length) return;
          gsap.fromTo(
            words,
            {
              opacity: 0,
              scale: 1.18,
              filter: 'blur(10px)',
              y: 12,
            },
            {
              opacity: 1,
              scale: 1,
              filter: 'blur(0px)',
              y: 0,
              duration: 0.8,
              stagger: 0.09,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
              scrollTrigger: {
                trigger: heading,
                start: 'top 86%',
                once: true,
              },
            }
          );
        });

        const descriptions = pageRef.current?.querySelectorAll('[data-animate-desc]');
        descriptions?.forEach((desc) => {
          gsap.fromTo(
            desc,
            {
              opacity: 0,
              y: 18,
              filter: 'blur(6px)',
            },
            {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.85,
              delay: 0.16,
              ease: 'power3.out',
              clearProps: 'transform,opacity,filter',
              scrollTrigger: {
                trigger: desc,
                start: 'top 88%',
                once: true,
              },
            }
          );
        });

        const showcaseItems = collectionsRef.current?.querySelectorAll('[data-showcase-item]');
        if (showcaseItems?.length && collectionsRef.current) {
          gsap.from(showcaseItems, {
            y: 28,
            opacity: 0,
            duration: 0.75,
            stagger: 0.12,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: collectionsRef.current,
              start: 'top 88%',
              once: true,
            },
          });
        }

        const faqItems = faqRef.current?.querySelectorAll('[data-faq-item]');
        if (faqItems?.length && faqRef.current) {
          gsap.from(faqItems, {
            y: 22,
            opacity: 0,
            duration: 0.65,
            stagger: 0.08,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: faqRef.current,
              start: 'top 84%',
              once: true,
            },
          });
        }

        const ctaReveals = ctaRef.current?.querySelectorAll('[data-cta-reveal]');
        if (ctaReveals?.length && ctaRef.current) {
          gsap.from(ctaReveals, {
            y: 24,
            opacity: 0,
            duration: 0.8,
            stagger: 0.12,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: ctaRef.current,
              start: 'top 88%',
              once: true,
            },
          });
        }
      });
    }, pageRef);

    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) ScrollTrigger.refresh();
    });

    return () => {
      cancelled = true;
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 320);
    return () => window.clearTimeout(timer);
  }, [openFaqId]);

  const { cursorRef, handleCardEnter, handleCardMove, handleCardLeave } =
    useCocoaBeanCursor(prefersReducedMotion);

  return (
    <div ref={pageRef} className="bg-white text-[#2F140D] overflow-x-clip">
      {/* 1. Full-Bleed Dark Chocolate Wave Hero (Pinned & Covered by Sheet) */}
      <section
        ref={heroRef}
        className="relative z-10 w-full h-[100svh] min-h-[560px] max-h-[960px] flex flex-col justify-between bg-[#2F140D] text-white overflow-hidden"
      >
        {/* Flowing liquid chocolate background */}
        <div
          ref={heroBgRef}
          className="absolute inset-0 z-0 pointer-events-none select-none will-change-transform"
        >
          <img
            src="/assets/landing-page/background-hero-home.jpeg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(47, 20, 13, 0) 0%, rgba(47, 20, 13, 0) 62%, rgba(47, 20, 13, 0.72) 86%, #2F140D 100%)',
            }}
          />
        </div>

        {/* Darkening veil as the content sheet covers the hero */}
        <div
          ref={heroVeilRef}
          className="absolute inset-0 z-[5] bg-[#1B0A06] opacity-0 pointer-events-none"
          aria-hidden="true"
        />

        {/* Centerpiece floating wooden chocolate box */}
        <div
          ref={heroBoxRef}
          className="relative z-10 min-h-0 flex-1 flex items-center justify-center pt-16 sm:pt-20 pb-2 px-6 sm:px-10 will-change-transform"
        >
          <img
            src="/assets/landing-page/hero-dark-nobg.png"
            alt="Louis-Aline Chocolatier wooden gift box filled with hand-painted Belgian pralines"
            width={1080}
            height={978}
            className="max-h-[42svh] sm:max-h-[46svh] lg:max-h-[50svh] w-auto max-w-[82%] sm:max-w-[440px] lg:max-w-[520px] object-contain drop-shadow-[0_24px_38px_rgba(12,4,2,0.55)] select-none"
            draggable={false}
          />
        </div>

        {/* Bottom editorial title & 2-line description */}
        <div
          ref={heroBottomRef}
          className="relative z-20 shrink-0 w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-12 pb-6 sm:pb-9 lg:pb-11 pt-2 will-change-transform"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-8">
            <h1 className="font-display text-[clamp(2.85rem,8.5vw,8rem)] font-normal leading-[0.98] tracking-[-0.01em] text-white pb-1 whitespace-nowrap shrink-0">
              Louis Aline
            </h1>

            <p className="max-w-[390px] md:max-w-[330px] lg:max-w-[440px] md:pb-2 text-[14px] sm:text-[14.5px] lg:text-[15.5px] leading-[1.55] text-white/95 font-light">
              Handcrafted Belgian pralines, fresh Nama ganache, and toasted mendiants made daily in
              Denpasar.
            </p>
          </div>
        </div>
      </section>

      {/* Covering Sheet that slides smoothly over the pinned hero */}
      <div ref={coverSheetRef} className="relative z-20 bg-white">
        {/* 2. Choose Your Chocolate */}
        <section
          ref={collectionsRef}
          id="collections"
          className="bg-white pt-16 sm:pt-24 lg:pt-24 pb-16 sm:pb-24 lg:pb-28"
        >
          <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14">
            <div className="text-center max-w-[560px] mx-auto">
              <AnimatedHeading
                text="Choose Your Chocolate"
                className="font-display text-[36px] sm:text-[46px] lg:text-[54px] font-normal leading-[1.1] text-[#2F140D]"
              />
              <p
                data-animate-desc
                className="mt-3 sm:mt-4 text-[14px] sm:text-[15.5px] lg:text-[16px] leading-[1.6] text-[#2F140D]"
              >
                Small-batch chocolates hand-tempered daily in Denpasar with Belgian couverture,
                fresh fruit ganache, and roasted nuts.
              </p>
            </div>

            <div
              onMouseLeave={handleCardLeave}
              className="mt-12 sm:mt-16 lg:mt-20 grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-6 lg:gap-12 items-start"
            >
              {CHOCOLATE_SHOWCASE.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  data-showcase-item
                  onMouseEnter={handleCardEnter}
                  onMouseMove={handleCardMove}
                  onMouseLeave={handleCardLeave}
                  className={`group flex flex-col items-center text-center rounded-md py-1 [@media(hover:hover)_and_(pointer:fine)]:cursor-none ${FOCUS_RING}`}
                >
                  <div className="w-full max-w-[300px] sm:max-w-[340px] lg:max-w-[380px] aspect-square flex items-center justify-center transition-transform duration-500 ease-out group-hover:-translate-y-1.5">
                    <img
                      src={item.imageUrl}
                      alt={item.alt}
                      width={1080}
                      height={1080}
                      className={`w-full h-full object-contain ${item.imageScaleClass ?? ''}`}
                      draggable={false}
                    />
                  </div>

                  <span className="mt-1 font-display text-[17px] sm:text-[18px] lg:text-[19px] font-normal leading-[1.2] text-[#2F140D]">
                    {item.subHeader}
                  </span>
                  <h3 className="mt-1 font-display text-[26px] md:text-[21px] lg:text-[31px] font-normal leading-[1.2] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                    {item.title}
                  </h3>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 2b. Sticky 400svh Horizontal Craftsmanship Story */}
        {prefersReducedMotion ? (
          <section
            ref={craftSectionRef}
            id="craft"
            aria-label="Our chocolate craft"
            className="bg-white py-16 sm:py-24 overflow-x-clip"
          >
            <div className="max-w-[1160px] mx-auto px-6 sm:px-10 flex flex-col gap-14 sm:gap-20">
              {CRAFT_STORY_STEPS.map((step) => (
                <CraftStoryCard key={step.id} step={step} />
              ))}
            </div>
          </section>
        ) : (
          <section
            ref={craftSectionRef}
            id="craft"
            aria-label="Our chocolate craft"
            className="relative h-[400svh] bg-white overflow-x-clip"
          >
            <div className="sticky top-0 h-[100svh] w-full overflow-hidden flex items-center bg-white">
              <div
                ref={craftTrackRef}
                className="flex items-center gap-16 sm:gap-28 lg:gap-44 pl-[8vw] sm:pl-[10vw] lg:pl-[12vw] pr-[10vw] sm:pr-[14vw] lg:pr-[18vw] will-change-transform"
              >
                {CRAFT_STORY_STEPS.map((step) => (
                  <CraftStoryCard key={step.id} step={step} />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 3. Loved by Connoisseurs */}
        <section id="reviews" className="bg-white py-16 sm:py-24 lg:py-28 overflow-x-clip">
          <div className="text-center max-w-[760px] mx-auto px-6">
            <AnimatedHeading
              text="Loved by Connoisseurs"
              className="font-display text-[38px] sm:text-[48px] lg:text-[58px] font-normal leading-[1.1] text-[#2F140D]"
            />
            <p
              data-animate-desc
              className="mt-3 sm:mt-4 max-w-[490px] mx-auto text-[14px] sm:text-[15.5px] lg:text-[16px] leading-[1.6] text-[#2F140D]"
            >
              Honest reflections from those who appreciate the finer notes of artisanal chocolate.
            </p>
          </div>

          <div className="relative mt-10 sm:mt-14 lg:mt-16 max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-10">
            <Swiper
              modules={[Autoplay, Keyboard, A11y]}
              slidesPerView={1}
              centeredSlides={false}
              loop={true}
              grabCursor={true}
              speed={750}
              spaceBetween={24}
              breakpoints={{
                768: { slidesPerView: 2, spaceBetween: 28 },
                1024: { slidesPerView: 3, spaceBetween: 24 },
                1280: { slidesPerView: 3, spaceBetween: 32 },
              }}
              autoplay={
                prefersReducedMotion
                  ? false
                  : {
                      delay: 3800,
                      disableOnInteraction: false,
                      pauseOnMouseEnter: true,
                    }
              }
              keyboard={{ enabled: true, onlyInViewport: true }}
              a11y={{
                enabled: true,
                prevSlideMessage: 'Previous review',
                nextSlideMessage: 'Next review',
              }}
              className="la-reviews-swiper w-full !py-2"
              aria-label="Customer reviews"
            >
              {SWIPER_REVIEWS.map((item) => (
                <SwiperSlide key={item.slideKey}>
                  <ReviewPillCard review={item.review} />
                </SwiperSlide>
              ))}
            </Swiper>
          </div>
        </section>

        {/* 3a. Bespoke & Large-Scale Custom Orders */}
        <section id="bespoke-orders" className="bg-[#F5EFEA] py-16 sm:py-24 lg:py-28">
          <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
            <div className="lg:col-span-6">
              <AnimatedHeading
                text="Bespoke & Large-Scale Orders"
                className="font-display text-[36px] sm:text-[46px] lg:text-[54px] font-normal leading-[1.08] text-[#2F140D]"
              />
              <p
                data-animate-desc
                className="mt-4 text-[15.5px] sm:text-[16px] leading-[1.65] text-[#5C4640] max-w-[54ch]"
              >
                Planning wedding favours, corporate hampers, or creations tailored beyond our
                standard box builder? Message our chocolatiers directly on WhatsApp to customize
                ingredients, chocolate designs, and packaging.
              </p>

              <dl className="mt-7 border-y border-[#E6DDD6] divide-y divide-[#E6DDD6]">
                <div className="py-4">
                  <dt className="text-[15px] font-semibold text-[#2F140D]">
                    Large &amp; Event Quantities
                  </dt>
                  <dd className="mt-1 text-[14.5px] leading-[1.6] text-[#5C4640]">
                    Wedding favours, corporate gifting, and milestone celebrations prepared to your
                    schedule.
                  </dd>
                </div>
                <div className="py-4">
                  <dt className="text-[15px] font-semibold text-[#2F140D]">
                    Custom Ingredients &amp; Flavours
                  </dt>
                  <dd className="mt-1 text-[14.5px] leading-[1.6] text-[#5C4640]">
                    Tailored ganache fillings, sweetness levels, or specific dietary requests.
                  </dd>
                </div>
                <div className="py-4">
                  <dt className="text-[15px] font-semibold text-[#2F140D]">
                    Custom Chocolate &amp; Box Design
                  </dt>
                  <dd className="mt-1 text-[14.5px] leading-[1.6] text-[#5C4640]">
                    Bespoke colour finishes, custom shapes or logos, and personalised ribbons or
                    gift sleeves.
                  </dd>
                </div>
              </dl>

              <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
                <a
                  href={bespokeWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center justify-center gap-2.5 px-7 min-h-[48px] rounded-[6px] bg-[#2F140D] hover:bg-[#421E14] text-white text-[15px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING}`}
                >
                  <MessageCircle className="w-[18px] h-[18px] stroke-[1.75]" aria-hidden="true" />
                  Chat on WhatsApp
                </a>
                <p className="text-[14px] leading-[1.5] text-[#5C4640]">
                  WhatsApp{' '}
                  <span className="tabular-price font-medium text-[#2F140D]">{storePhone}</span>,{' '}
                  {deliveryHours}
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="aspect-[5/4] overflow-hidden rounded-[6px] bg-[#E6DDD6]">
                <img
                  src="/assets/Hero/hero-light.jpg"
                  alt="Open Louis-Aline Chocolatier dark wood gift box filled with hand-painted Belgian pralines on warm stone"
                  width={1600}
                  height={1280}
                  className="w-full h-full object-cover select-none"
                  draggable={false}
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3b. Frequently Asked Questions */}
        <section ref={faqRef} id="faq" className="bg-white py-16 sm:py-24 lg:py-28">
          <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <div className="lg:col-span-5">
              <AnimatedHeading
                text="Frequently Asked Questions"
                className="font-display text-[38px] sm:text-[48px] lg:text-[56px] font-normal leading-[1.08] text-[#2F140D]"
              />
              <p
                data-animate-desc
                className="mt-4 text-[15px] sm:text-[16px] leading-[1.65] text-[#5C463E] max-w-[400px]"
              >
                Clear answers about allergens, storage, Bali delivery, custom gift boxes, and guest
                reordering.
              </p>

              <div className="mt-8 space-y-2.5 text-[14.5px] text-[#5C463E]">
                <p>
                  Need help with a large event box? WhatsApp{' '}
                  <a
                    href={bespokeWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`tabular-price font-medium text-[#2F140D] underline underline-offset-4 decoration-[#A67C3B] hover:text-[#6B232D] transition-colors rounded-sm ${FOCUS_RING}`}
                  >
                    {storePhone}
                  </a>
                </p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
                  <Link
                    to="/flavours"
                    className={`inline-flex items-center min-h-[40px] text-[#2F140D] underline underline-offset-4 decoration-[#A67C3B] hover:text-[#6B232D] transition-colors rounded-sm ${FOCUS_RING}`}
                  >
                    Flavour Guide
                  </Link>
                  <Link
                    to="/track"
                    className={`inline-flex items-center min-h-[40px] text-[#2F140D] underline underline-offset-4 decoration-[#A67C3B] hover:text-[#6B232D] transition-colors rounded-sm ${FOCUS_RING}`}
                  >
                    Track &amp; Reorder
                  </Link>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 border-y border-[#E6DED3] divide-y divide-[#E6DED3]">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                const btnId = `${item.id}-button`;
                const panelId = `${item.id}-panel`;

                return (
                  <div key={item.id} data-faq-item>
                    <button
                      type="button"
                      id={btnId}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className={`w-full min-h-[64px] py-5 sm:py-6 flex items-center justify-between gap-6 text-left group cursor-pointer ${FOCUS_RING}`}
                    >
                      <span className="font-display text-[23px] sm:text-[26px] lg:text-[28px] font-normal leading-[1.22] text-[#2F140D] group-hover:text-[#6B232D] transition-colors">
                        {item.question}
                      </span>
                      <Plus
                        className={`w-5 h-5 shrink-0 text-[#2F140D] transition-transform duration-300 ease-out ${
                          isOpen ? 'rotate-45 text-[#6B232D]' : 'rotate-0'
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={btnId}
                      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                        isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <p className="pb-6 pr-8 text-[15.5px] sm:text-[16px] leading-[1.68] text-[#5C463E]">
                          {item.answer}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Share the Sweetness Today */}
        <section
          ref={ctaRef}
          className="bg-white pt-8 sm:pt-14 lg:pt-18 pb-12 sm:pb-20 lg:pb-28 overflow-hidden"
        >
          <div className="max-w-[1160px] mx-auto px-6 sm:px-10 text-center">
            <AnimatedHeading
              text="Share the Sweetness Today"
              className="font-display text-[44px] sm:text-[66px] lg:text-[94px] xl:text-[104px] font-normal leading-[1.04] tracking-[-0.01em] text-[#2F140D]"
            />
            <p
              data-animate-desc
              className="mt-4 sm:mt-5 text-[14px] sm:text-[15.5px] lg:text-[16px] leading-[1.6] text-[#2F140D] max-w-[490px] mx-auto"
            >
              Bring home the luxury of Louis-Aline Chocolatier, or send a bespoke gift box straight
              to their door.
            </p>
          </div>

          <Link
            to="/customize"
            data-cta-reveal
            aria-label="Build your bespoke Louis-Aline gift box"
            className={`mt-2 sm:mt-4 lg:mt-6 block w-full ${FOCUS_RING}`}
          >
            <img
              src="/assets/landing-page/banner-product-home.png"
              alt="Hands presenting an open Louis-Aline Chocolatier wooden gift box filled with ten hand-painted pralines"
              width={1920}
              height={1080}
              onLoad={() => ScrollTrigger.refresh()}
              className="w-full h-auto block object-contain select-none"
              draggable={false}
            />
          </Link>
        </section>
      </div>

      {/* Cocoa bean "View" following cursor for Choose Your Chocolate cards */}
      <CocoaBeanCursor ref={cursorRef} label="View" />
    </div>
  );
}
