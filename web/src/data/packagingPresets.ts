import { EventTheme } from '../types';

export const PACKAGING_PRESETS: EventTheme[] = [
  {
    id: 'classic',
    name: 'Classic Walnut',
    badge: null,
    frameFinish: 'walnut',
    insert: '/assets/inserts/classic.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#7a4a22', '#d8b25a'],
  },
  {
    id: 'classic-white',
    name: 'Classic White',
    badge: null,
    frameFinish: 'white',
    insert: '/assets/inserts/charcoal-matte.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#2f140d', '#c9a46b'],
  },
  {
    id: 'charcoal-walnut',
    name: 'Walnut Charcoal',
    badge: null,
    frameFinish: 'walnut',
    insert: '/assets/inserts/charcoal-matte.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#2a2320', '#d8b25a'],
  },
  {
    id: 'botanical-white',
    name: 'Botanical White',
    badge: 'Popular',
    frameFinish: 'white',
    insert: '/assets/inserts/botanical-leaf.jpg',
    scene: '/assets/scenes/birthday.jpg',
    ribbon: ['#244b34', '#d8b25a'],
  },
  {
    id: 'birthday',
    name: 'Birthday Floral',
    badge: 'Popular',
    frameFinish: 'walnut',
    insert: '/assets/inserts/birthday.jpg',
    scene: '/assets/scenes/birthday.jpg',
    ribbon: ['#6d3f1d', '#e2bd62'],
  },
  {
    id: 'love',
    name: 'Love & Romance',
    badge: 'Popular',
    frameFinish: 'walnut',
    insert: '/assets/inserts/love.jpg',
    scene: '/assets/scenes/love.jpg',
    ribbon: ['#d46b9a', '#e2bd62'],
  },
  {
    id: 'thankyou',
    name: 'Thank You Daisy',
    badge: null,
    frameFinish: 'walnut',
    insert: '/assets/inserts/thankyou.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#8a5a2b', '#e0bb55'],
  },
  {
    id: 'christmas-white',
    name: 'Christmas White',
    badge: 'Seasonal',
    frameFinish: 'white',
    insert: '/assets/inserts/christmas-ornaments.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#214530', '#e5c15d'],
  },
  {
    id: 'christmas',
    name: 'Christmas Royale',
    badge: 'Seasonal',
    frameFinish: 'walnut',
    insert: '/assets/inserts/christmas-royale.jpg',
    scene: '/assets/scenes/classic.jpg',
    ribbon: ['#8e1f26', '#e5c15d'],
  },
  {
    id: 'easter',
    name: 'Easter Garden',
    badge: 'Seasonal',
    frameFinish: 'walnut',
    insert: '/assets/inserts/easter-garden.jpg',
    scene: '/assets/scenes/birthday.jpg',
    ribbon: ['#4d8636', '#e7c96d'],
  },
];

export const PACKAGE_THEME_OVERRIDE_BY_ID: Record<string, string> = {
  'art-classic-10': 'classic',
  'art-assorted-14': 'classic',
  'art-flower-24': 'classic',
  'art-box-15': 'classic-white',
  'birthday-box-12': 'classic-white',
  'anniversary-box-20': 'charcoal-walnut',
  'birthday-box-20': 'charcoal-walnut',
  'birthday-botanical-12': 'botanical-white',
  'birthday-box-17': 'birthday',
  'love-box-12': 'love',
  'love-box-20': 'love',
  'thank-you-box-12': 'thankyou',
  'thank-you-box-20': 'thankyou',
  'christmas-tree-12': 'christmas-white',
  'christmas-bonbons-10': 'christmas',
  'christmas-box-20': 'christmas',
  'christmas-flower-24': 'christmas',
  'easter-box-24': 'easter',
  'passion-box-10': 'classic',
  'passion-box-15': 'classic',
  'passion-box-24': 'classic',
};

export const DEFAULT_TOPPER_FOR_THEME: Record<string, string> = {
  classic: 'none',
  'classic-white': 'none',
  'charcoal-walnut': 'none',
  easter: 'none',
  birthday: 'birthday',
  'botanical-white': 'birthday',
  love: 'love',
  thankyou: 'thanks',
  christmas: 'xmas',
  'christmas-white': 'xmas',
};

const PRESET_IDS = new Set(PACKAGING_PRESETS.map((p) => p.id));

export function mergePackagingThemes(apiThemes: EventTheme[] = []): EventTheme[] {
  const extra = apiThemes
    .filter((t) => !PRESET_IDS.has(t.id))
    .map((t) => ({ ...t, frameFinish: t.frameFinish ?? 'walnut' }));
  return [...PACKAGING_PRESETS, ...extra];
}

export function resolvePackageThemeId(pkgId: string, fallback?: string | null): string {
  return PACKAGE_THEME_OVERRIDE_BY_ID[pkgId] || fallback || 'classic';
}
