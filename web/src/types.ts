export interface BoxSlot {
  x: number;
  y: number;
  shape: 'round' | 'leaf' | 'heart' | 'square' | 'pyramid' | 'cup';
  rot?: number;
}

export interface BoxTemplate {
  id: string;
  name: string;
  short: string;
  pralineLine: 'art' | 'passion' | 'mixed' | string;
  price: number;
  w: number;
  h: number;
  themable: boolean;
  topper: { x: number; y: number; w: number; h: number } | null;
  cupGrid: { cols: number; rows: number; cell: number; pad: number } | null;
  slots: BoxSlot[];
  packagingSkuId: string;
  isSeasonal: boolean;
}

export type ExpiryKind = 'raw' | 'sku';
export type ExpiryLotStatus = 'fine' | 'expired';

export interface ExpiryReportRow {
  kind: ExpiryKind;
  lotId: string;
  itemId: string;
  name: string;
  unit: string;
  expiryDate: string | null;
  remainingQty: number;
  /** Usage pace per day, rounded to one decimal. */
  usagePace: number;
  /** Days of history the pace is based on (1..14, 0 when none). */
  usageDays: number;
  /** Pace x horizon, 0 for an expired lot. */
  projectedUsage: number;
  /** Remaining quantity expected at expiry (whole units). */
  projectedLeftover: number;
  status: ExpiryLotStatus;
  recommendation: string;
  shelfLifeDays: number | null;
  receivedAt: string;
}

export interface ShelfLifeItem {
  kind: ExpiryKind;
  id: string;
  name: string;
  unit: string;
  shelfLifeDays: number;
}

export interface ExpiryReport {
  asOf: string;
  today: string;
  horizon: number;
  lots: ExpiryReportRow[];
  shelfLife: { raw: ShelfLifeItem[]; sku: ShelfLifeItem[] };
  alerts: { expiringSoon: number; expired: number };
}

export interface ExpiryWriteOffResult {
  ok: boolean;
  wroteOffQty: number;
  remainingQty: number;
  unitCostIdr: number;
  lossIdr: number;
  movementId: string;
}

export interface EventTheme {
  id: string;
  name: string;
  badge?: string | null;
  frameFinish?: 'walnut' | 'white';
  insert: string;
  scene: string;
  ribbon: [string, string];
}

export interface TopperPreset {
  id: string;
  label: string;
  text?: string;
  skuId?: string | null;
}

export interface SkuItem {
  id: string;
  code?: string | null;
  name: string;
  skuType: 'art_praline' | 'passion_praline' | 'mendiant' | 'mendiant_coin' | 'nama' | 'box_packaging' | 'topper' | string;
  shape?: 'round' | 'leaf' | 'heart' | 'square' | 'pyramid' | null;
  isMolded: boolean;
  alcohol: boolean;
  nuts: boolean;
  description: string;
  imageUrl?: string | null;
  onHand: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  retailPriceIdr: number;
  totalSold?: number;
  isBestSeller?: boolean;
}

export interface CatalogOption {
  id: string;
  label: string;
  upchargeIdr: number;
  skuId: string;
}

export interface CatalogPackage {
  id: string;
  name: string;
  collection: string;
  productKind: 'customizable_box' | 'standard_product' | 'combo_box' | string;
  description: string;
  priceIdr: number;
  imageUrl: string;
  boxTemplateId?: string | null;
  themeId?: string | null;
  topperId?: string | null;
  defaultSlots?: string[] | null;
  fixedComponents?: Array<{ skuId: string; qty: number }> | null;
  options?: CatalogOption[] | null;
  isFeatured: boolean;
  totalSold?: number;
  isBestSeller?: boolean;
}

export interface BaliArea {
  id: string;
  name: string;
  regency: string;
  lat: number;
  lng: number;
}

export type FlavourFlagKey = 'nuts' | 'fruit' | 'alcohol' | 'dairy' | 'gluten' | 'coffee';

export type FlavourFlags = Record<FlavourFlagKey, boolean>;

export interface FlavourProfileItem {
  key: string;
  id: string;
  skuId: string | null;
  category: 'art_praline' | 'passion_praline' | 'nama' | 'mendiant';
  name: string;
  desc: string;
  keyIngredients: string[];
  flags: FlavourFlags;
  sortOrder?: number;
}

export interface StorefrontBootstrap {
  store: {
    name: string;
    tagline: string;
    address: string;
    phone: string;
    whatsapp: string;
    deliveryHours: string;
  };
  boxes: BoxTemplate[];
  themes: EventTheme[];
  toppers: TopperPreset[];
  packages: CatalogPackage[];
  skus: SkuItem[];
  flavourProfiles: FlavourProfileItem[];
  baliAreas: BaliArea[];
  deliveryTimeSlots: string[];
  infoCharts: Array<{ id: string; title: string; imageUrl: string }>;
}

export interface BoxDesignState {
  boxId: string;
  theme: string;
  slots: Array<string | null>;
  topper: string;
  topperText: string;
  message: string;
}

export interface CartItem {
  cartId: string;
  orderSource: 'catalog_direct' | 'catalog_swapped' | 'full_custom';
  catalogPackageId?: string | null;
  boxTemplateId?: string | null;
  themeId?: string | null;
  topperId?: string | null;
  topperText?: string | null;
  giftNote?: string | null;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  qty: number;
  unitPriceIdr: number;
  slots?: Array<string | null>;
  mendiantSlots?: Array<string | null>;
  namaSections?: Array<string | null>;
  selectedOptionId?: string | null;
  /** Exact per-unit SKU consumption for client-side cart stock checks */
  consumedSkus: Record<string, number>;
}

export interface ShippingQuoteOption {
  method: 'gosend_instant' | 'gosend_sameday' | 'arrange_own_gosend' | 'self_pickup';
  label: string;
  subtitle: string;
  eta: string;
  distanceKm: number;
  baseFeeIdr: number;
  bufferIdr: number;
  totalFeeIdr: number;
  recommended?: boolean;
  advisory?: string;
  available: boolean;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  deliveryMethod: string;
  deliveryArea?: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  deliveryDistanceKm?: number | null;
  deliveryAddress?: string | null;
  deliveryDate: string;
  deliveryTimeSlot: string;
  deliveryBaseFeeIdr: number;
  deliveryBufferIdr: number;
  deliveryFeeIdr: number;
  subtotalIdr: number;
  totalIdr: number;
  totalCogsIdr: number;
  grossProfitIdr?: number;
  grossMarginPct?: number;
  paymentMethod: string;
  status: string;
  expiresAt: string;
  paidAt?: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    orderSource: string;
    catalogPackageId?: string | null;
    boxTemplateId?: string | null;
    themeId?: string | null;
    topperId?: string | null;
    topperText?: string | null;
    giftNote?: string | null;
    title: string;
    qty: number;
    unitPriceIdr: number;
    unitCostAtSaleIdr: number;
    designPayload?: (BoxDesignState & {
      mode?: string;
      mendiantSlots?: Array<string | null> | null;
      grid?: string;
      split?: number;
      sections?: Array<string | null>;
      hasCognac?: boolean;
    }) | null;
    slots: Array<{ skuId: string; skuName?: string; skuType?: string; qty: number; unitCostAtSaleIdr: number }>;
  }>;
}
