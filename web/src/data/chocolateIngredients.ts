import type { FlavourFlagKey, FlavourFlags, FlavourProfileItem } from '../types';

export type IngredientFlagKey = FlavourFlagKey;

export type IngredientFlags = FlavourFlags;

export type ChocolateIngredientItem = FlavourProfileItem;

export type IngredientCategory = 'art_praline' | 'passion_praline' | 'nama' | 'mendiant';

export interface IngredientFilterMeta {
  key: IngredientFlagKey;
  label: string;
  excludeLabel: string;
  icon: string;
  isMajorAllergen: boolean;
}

export const EMPTY_INGREDIENT_FLAGS: IngredientFlags = {
  nuts: false,
  fruit: false,
  alcohol: false,
  dairy: false,
  gluten: false,
  coffee: false,
};

export const INGREDIENT_FILTERS: IngredientFilterMeta[] = [
  {
    key: 'nuts',
    label: 'Nuts',
    excludeLabel: 'No Nuts',
    icon: '/assets/ingredients/nuts.png',
    isMajorAllergen: true,
  },
  {
    key: 'alcohol',
    label: 'Alcohol',
    excludeLabel: 'No Alcohol',
    icon: '/assets/ingredients/alcohol.png',
    isMajorAllergen: true,
  },
  {
    key: 'dairy',
    label: 'Dairy',
    excludeLabel: 'No Dairy',
    icon: '/assets/ingredients/dairy.png',
    isMajorAllergen: false,
  },
  {
    key: 'gluten',
    label: 'Gluten',
    excludeLabel: 'No Gluten',
    icon: '/assets/ingredients/gluten.png',
    isMajorAllergen: true,
  },
  {
    key: 'fruit',
    label: 'Fruit',
    excludeLabel: 'No Fruit',
    icon: '/assets/ingredients/fruit.png',
    isMajorAllergen: false,
  },
  {
    key: 'coffee',
    label: 'Coffee',
    excludeLabel: 'No Coffee',
    icon: '/assets/ingredients/coffee.png',
    isMajorAllergen: false,
  },
];

/** Maps a live profile category to the storefront detail route group. */
export function ingredientGroupFromCategory(
  category: IngredientCategory | string
): 'praline' | 'nama' | 'mendiant' {
  if (category === 'nama') return 'nama';
  if (category === 'mendiant') return 'mendiant';
  return 'praline';
}

/**
 * Finds the live Flavour Profile for a storefront category and flavour id.
 * Pralines accept either Art or Passion category because detail routes only expose `praline`.
 */
export function getIngredientMeta(
  profiles: FlavourProfileItem[],
  category: 'praline' | 'nama' | 'mendiant',
  id: string
): ChocolateIngredientItem | undefined {
  if (category === 'praline') {
    return (
      profiles.find((item) => item.category === 'art_praline' && item.id === id) ??
      profiles.find((item) => item.category === 'passion_praline' && item.id === id)
    );
  }
  return profiles.find((item) => item.category === category && item.id === id);
}

/** Finds a Flavour Profile by its globally unique `<category>:<id>` key. */
export function getIngredientByKey(
  profiles: FlavourProfileItem[],
  key: string
): ChocolateIngredientItem | undefined {
  return profiles.find((item) => item.key === key);
}

export function getIngredientIcon(ingredientLabel: string): string {
  const s = ingredientLabel.toLowerCase();
  if (
    s.includes('pistachio') ||
    s.includes('hazelnut') ||
    s.includes('almond') ||
    s.includes('cashew') ||
    s.includes('nut')
  ) {
    return '/assets/ingredients/nuts.png';
  }
  if (s.includes('matcha')) {
    return '/assets/ingredients/matcha.png';
  }
  if (s.includes('coffee') || s.includes('espresso')) {
    return '/assets/ingredients/coffee.png';
  }
  if (
    s.includes('baileys') ||
    s.includes('liqueur') ||
    s.includes('cointreau') ||
    s.includes('rum') ||
    s.includes('cognac')
  ) {
    return '/assets/ingredients/alcohol.png';
  }
  if (s.includes('feuilletine') || s.includes('wafer')) {
    return '/assets/ingredients/gluten.png';
  }
  if (s.includes('coconut')) {
    return '/assets/ingredients/coconut.png';
  }
  if (s.includes('sea salt') || s.includes('caramel')) {
    return '/assets/ingredients/caramel-salt.png';
  }
  if (s.includes('pumpkin seed') || s.includes('sesame')) {
    return '/assets/ingredients/seeds.png';
  }
  if (s.includes('cinnamon') || s.includes('vanilla') || s.includes('lavender')) {
    return '/assets/ingredients/spices-floral.png';
  }
  if (
    s.includes('mango') ||
    s.includes('raspberry') ||
    s.includes('orange') ||
    s.includes('strawberry') ||
    s.includes('fig') ||
    s.includes('berry') ||
    s.includes('goji') ||
    s.includes('raisin')
  ) {
    return '/assets/ingredients/fruit.png';
  }
  if (s.includes('butter') || s.includes('cream')) {
    return '/assets/ingredients/dairy.png';
  }
  return '/assets/ingredients/chocolate.png';
}
