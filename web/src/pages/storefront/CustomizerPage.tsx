import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, SlidersHorizontal, Star, X } from 'lucide-react';
import { useStorefront } from '../../context/StorefrontContext';
import { useCart } from '../../context/CartContext';
import { BoxDesignState, SkuItem } from '../../types';
import { fitsSlot, formatRp, SLOT_LABEL } from '../../lib/format';
import { DEFAULT_TOPPER_FOR_THEME } from '../../data/packagingPresets';
import { preloadPralinePhotos, pralineThumbnail } from '../../canvas/sprites';
import { BoxCanvasStage, BoxCanvasStageHandle } from '../../components/BoxCanvasStage';
import {
  capturePralineBoxThumbnail,
  renderCustomTrayPreview,
  renderGiftPresentationView,
  renderInsideBoxView,
  renderMendiantBoxThumbnail,
  renderMixBoxThumbnail,
  renderNamaBoxThumbnail,
  renderTastingCardView,
} from '../../canvas/previewRenderer';
import {
  MendiantsInteractiveBox,
  MixHamperInteractiveBox,
  NamaInteractiveBox,
} from '../../components/RealisticCustomTrays';

type ProductTab = 'praline' | 'nama' | 'mendiants' | 'mix';
type PreviewTab = 'inside' | 'presentation' | 'tasting';
type QuickBarFilter =
  | 'all'
  | 'best'
  | 'hand_painted'
  | 'classic'
  | 'leaf'
  | 'heart'
  | 'round'
  | 'square'
  | 'pyramid';
type NamaSplit = 1 | 2 | 5;
type MixTarget = { kind: 'praline' | 'mendiant'; index: number } | null;

interface NamaFlavour {
  id: string;
  name: string;
  shortName: string;
  note: string;
  alcohol: boolean;
  nuts: boolean;
  upcharge: number;
}

interface ReorderDraft {
  boxId?: string;
  boxTemplateId?: string;
  theme?: string;
  themeId?: string;
  topper?: string;
  topperId?: string;
  topperText?: string | null;
  message?: string;
  giftNote?: string | null;
  slots?: Array<string | null>;
  catalogPackageId?: string | null;
  title?: string | null;
  unitPriceIdr?: number | null;
}

const NAMA_FLAVOURS: NamaFlavour[] = [
  {
    id: 'raw-dark',
    name: 'Raw Dark 70%',
    shortName: 'Raw Dark',
    note: 'Deep bittersweet dark chocolate ganache.',
    alcohol: false,
    nuts: false,
    upcharge: 0,
  },
  {
    id: 'matcha',
    name: 'Ceremonial Matcha',
    shortName: 'Matcha',
    note: 'Earthy Japanese green tea white ganache.',
    alcohol: false,
    nuts: false,
    upcharge: 0,
  },
  {
    id: 'salted-caramel',
    name: 'Salted Caramel',
    shortName: 'Caramel',
    note: 'Soft butter caramel with Bali sea salt.',
    alcohol: false,
    nuts: false,
    upcharge: 0,
  },
  {
    id: 'hazelnut',
    name: 'Hazelnut Praline',
    shortName: 'Hazelnut',
    note: 'Smooth roasted hazelnut milk ganache.',
    alcohol: false,
    nuts: true,
    upcharge: 0,
  },
  {
    id: 'coffee',
    name: 'Bali Coffee',
    shortName: 'Coffee',
    note: 'Aromatic roasted island coffee ganache.',
    alcohol: false,
    nuts: false,
    upcharge: 0,
  },
  {
    id: 'cognac',
    name: 'Aged Cognac Reserve',
    shortName: 'Cognac',
    note: 'Rich dark ganache infused with aged cognac.',
    alcohol: true,
    nuts: false,
    upcharge: 50000,
  },
];

const NAMA_BY_ID: Record<string, NamaFlavour> = Object.fromEntries(
  NAMA_FLAVOURS.map((f) => [f.id, f])
);

const DEFAULT_NAMA_SECTIONS: Record<NamaSplit, string[]> = {
  1: ['raw-dark'],
  2: ['raw-dark', 'matcha'],
  5: ['raw-dark', 'salted-caramel', 'matcha', 'hazelnut', 'coffee'],
};

const MENDIANT_TOP_IMAGE_BY_ID: Record<string, string> = {
  'mendiant-dark': '/assets/Mendiant/34-cut/mendiant-dark-orange.png',
  'mendiant-milk': '/assets/Mendiant/34-cut/mendiant-dark-fig.png',
  'mendiant-white': '/assets/Mendiant/34-cut/mendiant-white-wreath.png',
  'mendiant-matcha': '/assets/Mendiant/34-cut/mendiant-matcha.png',
  'mendiant-ruby': '/assets/Mendiant/34-cut/mendiant-ruby.png',
};

const MENDIANT_34_IMAGE_BY_ID: Record<string, string> = {
  'mendiant-dark': '/assets/Mendiant/34/mendiant-dark-orange.png',
  'mendiant-milk': '/assets/Mendiant/34/mendiant-dark-fig.png',
  'mendiant-white': '/assets/Mendiant/34/mendiant-white-wreath.png',
  'mendiant-matcha': '/assets/Mendiant/34/mendiant-matcha.png',
  'mendiant-ruby': '/assets/Mendiant/34/mendiant-ruby.png',
};

const PRODUCT_TABS: Array<{ id: ProductTab; label: string }> = [
  { id: 'praline', label: 'Praline Box' },
  { id: 'nama', label: 'Nama Chocolate' },
  { id: 'mendiants', label: 'Mendiants' },
  { id: 'mix', label: 'Mix Hamper (24 pcs)' },
];

const SHAPE_FILTER_ORDER: Array<'leaf' | 'heart' | 'round' | 'square' | 'pyramid'> = [
  'leaf',
  'heart',
  'round',
  'square',
  'pyramid',
];

const MENDIANT_PREFERRED_ORDER = [
  'mendiant-dark',
  'mendiant-milk',
  'mendiant-white',
  'mendiant-matcha',
  'mendiant-ruby',
];

function shapeDisplayLabel(shape: string | null | undefined): string {
  if (!shape) return 'Chocolate';
  const raw = SLOT_LABEL[shape] || shape;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function allergenText(sku: Pick<SkuItem, 'alcohol' | 'nuts'>): string | null {
  if (sku.nuts && sku.alcohol) return 'Contains nuts and alcohol';
  if (sku.nuts) return 'Contains nuts';
  if (sku.alcohol) return 'Contains alcohol';
  return null;
}

function sortFlavorsBestFirst(list: SkuItem[]): SkuItem[] {
  return [...list].sort((a, b) => {
    const aBest = a.isBestSeller ? 1 : 0;
    const bBest = b.isBestSeller ? 1 : 0;
    if (aBest !== bBest) return bBest - aBest;
    const aSold = a.totalSold || 0;
    const bSold = b.totalSold || 0;
    if (aSold !== bSold) return bSold - aSold;
    return a.name.localeCompare(b.name);
  });
}

function sortMendiantCoins(coins: SkuItem[]): SkuItem[] {
  return [...coins].sort((a, b) => {
    const ia = MENDIANT_PREFERRED_ORDER.indexOf(a.id);
    const ib = MENDIANT_PREFERRED_ORDER.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.name.localeCompare(b.name);
  });
}

function resolveTabFromParams(params: URLSearchParams): ProductTab {
  const typeParam = (params.get('type') || '').toLowerCase();
  if (typeParam === 'nama') return 'nama';
  if (typeParam === 'mendiants' || typeParam === 'mendiant') return 'mendiants';
  if (typeParam === 'mix') return 'mix';
  if (typeParam === 'praline' || typeParam === 'pralines') return 'praline';

  if (params.get('reorder') === '1' || params.get('flavour')) return 'praline';

  const pkg = (params.get('package') || '').toLowerCase();
  if (pkg === 'mixed-pralines-mendiants') return 'mix';
  if (pkg.startsWith('nama-')) return 'nama';
  if (pkg.startsWith('mendiant-')) return 'mendiants';

  return 'praline';
}

function stockDotInfo(
  available: number,
  reorderLevel: number
): { dot: string; text: string; label: string } {
  if (available <= 0) {
    return { dot: 'bg-danger', text: 'text-danger', label: 'Out of stock today' };
  }
  if (available <= Math.max(2, reorderLevel)) {
    return { dot: 'bg-gold-rule', text: 'text-gold-rule', label: `Low stock (${available} left)` };
  }
  return { dot: 'bg-success', text: 'text-success', label: `${available} left` };
}

function buildPresetCoins(
  count: number,
  coins: SkuItem[],
  mode: 'assorted' | 'dark_milk' | 'all_dark',
  cartUsage: Record<string, number>
): Array<string | null> {
  const result: Array<string | null> = Array(count).fill(null);
  if (!coins.length) return result;

  const usage: Record<string, number> = {};
  const orderedIds =
    mode === 'all_dark'
      ? ['mendiant-dark']
      : mode === 'dark_milk'
        ? ['mendiant-dark', 'mendiant-milk']
        : sortMendiantCoins(coins).map((c) => c.id);

  const byId = Object.fromEntries(coins.map((c) => [c.id, c]));

  for (let i = 0; i < count; i += 1) {
    let picked: string | null = null;
    for (let offset = 0; offset < orderedIds.length; offset += 1) {
      const candidateId = orderedIds[(i + offset) % orderedIds.length];
      const sku = byId[candidateId];
      if (!sku) continue;
      const avail = sku.available - (cartUsage[candidateId] || 0) - (usage[candidateId] || 0);
      if (avail > 0) {
        picked = candidateId;
        break;
      }
    }
    if (picked) {
      result[i] = picked;
      usage[picked] = (usage[picked] || 0) + 1;
    }
  }
  return result;
}

const CUSTOMIZER_DRAFT_KEY = 'la_customizer_draft_v1';
const VALID_PRODUCT_TABS: readonly ProductTab[] = ['praline', 'nama', 'mendiants', 'mix'];
const VALID_NAMA_SPLITS: readonly NamaSplit[] = [1, 2, 5];

interface CustomizerDraft {
  version: 1;
  activeTab?: ProductTab;
  design?: Partial<BoxDesignState>;
  sourcePackageId?: string | null;
  sourcePackageTitle?: string | null;
  sourcePackagePrice?: number | null;
  namaSplit?: NamaSplit;
  namaSections?: Array<string | null>;
  namaGiftNote?: string;
  mendiantSlots?: Array<string | null>;
  mendiantGiftNote?: string;
  mixSlots?: Array<string | null>;
  mixMendiantSlots?: Array<string | null>;
  mixGiftNote?: string;
}

function normalizeSlotArray(raw: unknown, length: number): Array<string | null> {
  if (!Array.isArray(raw)) return Array(length).fill(null);
  const out: Array<string | null> = raw
    .slice(0, length)
    .map((item) => (typeof item === 'string' && item.trim() ? item : null));
  while (out.length < length) out.push(null);
  return out;
}

function hasUrlTabOverride(params: URLSearchParams): boolean {
  return Boolean(
    params.get('type') ||
      params.get('package') ||
      params.get('flavour') ||
      params.get('reorder') === '1'
  );
}

function loadCustomizerDraft(): CustomizerDraft | null {
  try {
    const raw = localStorage.getItem(CUSTOMIZER_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return null;

    const draft: CustomizerDraft = { version: 1 };

    if (
      typeof obj.activeTab === 'string' &&
      (VALID_PRODUCT_TABS as readonly string[]).includes(obj.activeTab)
    ) {
      draft.activeTab = obj.activeTab as ProductTab;
    }

    if (obj.design && typeof obj.design === 'object' && !Array.isArray(obj.design)) {
      const d = obj.design as Record<string, unknown>;
      draft.design = {
        boxId: typeof d.boxId === 'string' ? d.boxId : undefined,
        theme: typeof d.theme === 'string' ? d.theme : undefined,
        slots: Array.isArray(d.slots)
          ? d.slots.map((s) => (typeof s === 'string' && s.trim() ? s : null))
          : undefined,
        topper: typeof d.topper === 'string' ? d.topper : undefined,
        topperText: typeof d.topperText === 'string' ? d.topperText.slice(0, 22) : undefined,
        message: typeof d.message === 'string' ? d.message.slice(0, 250) : undefined,
      };
    }

    draft.sourcePackageId =
      typeof obj.sourcePackageId === 'string' && obj.sourcePackageId.trim()
        ? obj.sourcePackageId
        : null;
    draft.sourcePackageTitle =
      typeof obj.sourcePackageTitle === 'string' && obj.sourcePackageTitle.trim()
        ? obj.sourcePackageTitle
        : null;
    draft.sourcePackagePrice =
      typeof obj.sourcePackagePrice === 'number' &&
      Number.isFinite(obj.sourcePackagePrice) &&
      obj.sourcePackagePrice > 0
        ? obj.sourcePackagePrice
        : null;

    if (
      typeof obj.namaSplit === 'number' &&
      (VALID_NAMA_SPLITS as readonly number[]).includes(obj.namaSplit)
    ) {
      const split = obj.namaSplit as NamaSplit;
      draft.namaSplit = split;
      if (Array.isArray(obj.namaSections)) {
        draft.namaSections = normalizeSlotArray(obj.namaSections, split).map((id) =>
          id && NAMA_BY_ID[id] ? id : null
        );
      }
    }

    if (typeof obj.namaGiftNote === 'string') {
      draft.namaGiftNote = obj.namaGiftNote.slice(0, 250);
    }

    if (Array.isArray(obj.mendiantSlots)) {
      draft.mendiantSlots = normalizeSlotArray(obj.mendiantSlots, 10);
    }

    if (typeof obj.mendiantGiftNote === 'string') {
      draft.mendiantGiftNote = obj.mendiantGiftNote.slice(0, 250);
    }

    if (Array.isArray(obj.mixSlots)) {
      draft.mixSlots = normalizeSlotArray(obj.mixSlots, 16);
    }

    if (Array.isArray(obj.mixMendiantSlots)) {
      draft.mixMendiantSlots = normalizeSlotArray(obj.mixMendiantSlots, 8);
    }

    if (typeof obj.mixGiftNote === 'string') {
      draft.mixGiftNote = obj.mixGiftNote.slice(0, 250);
    }

    return draft;
  } catch {
    return null;
  }
}

export function CustomizerPage() {
  const {
    data,
    loading,
    boxesById,
    themesById,
    skusById,
    allPralines,
    mendiantCoins: rawMendiantCoins,
    refreshStock,
  } = useStorefront();
  const { addItem, cartSkuUsage, openDrawer } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  const mendiantCoins = useMemo(() => sortMendiantCoins(rawMendiantCoins), [rawMendiantCoins]);
  const [savedDraft] = useState<CustomizerDraft | null>(() => loadCustomizerDraft());

  const [activeTab, setActiveTab] = useState<ProductTab>(() => {
    if (hasUrlTabOverride(searchParams)) {
      return resolveTabFromParams(searchParams);
    }
    return savedDraft?.activeTab ?? 'praline';
  });

  // Sync activeTab if URL changes (e.g. clicking link from Catalog or Header)
  useEffect(() => {
    const typeParam = searchParams.get('type');
    const pkgParam = searchParams.get('package');
    const flavourParam = searchParams.get('flavour');
    const reorderParam = searchParams.get('reorder');
    if (typeParam || pkgParam || flavourParam || reorderParam) {
      setActiveTab(resolveTabFromParams(searchParams));
    }
  }, [searchParams]);

  // --- Unified Studio Search, Box Dropdown & Filter Popover State ---
  const [searchQuery, setSearchQuery] = useState('');
  const [boxDropdownOpen, setBoxDropdownOpen] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const boxDropdownRef = useRef<HTMLDivElement | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);

  // --- Shared Praline Sprite / Broken Image State ---
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [spriteVersion, setSpriteVersion] = useState(0);

  // --- Tab 1: Praline Box State (UNIFIED 23 PRALINES) ---
  const canvasRef = useRef<BoxCanvasStageHandle | null>(null);
  const dragSpritesRef = useRef<Record<string, HTMLImageElement | null>>({});
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const previewCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const wasPreviewOpenRef = useRef(false);

  const [initialized, setInitialized] = useState(false);
  const [sourcePackageId, setSourcePackageId] = useState<string | null>(null);
  const [sourcePackageTitle, setSourcePackageTitle] = useState<string | null>(null);
  const [sourcePackagePrice, setSourcePackagePrice] = useState<number | null>(null);

  const [design, setDesign] = useState<BoxDesignState>({
    boxId: 'p12',
    theme: 'classic',
    slots: [],
    topper: 'none',
    topperText: '',
    message: '',
  });
  const [topperManuallySet, setTopperManuallySet] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(-1);
  const [swapMode, setSwapMode] = useState(false);
  const [noAlcohol, setNoAlcohol] = useState(false);
  const [noNuts, setNoNuts] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickBarFilter>('all');
  const [orderStep, setOrderStep] = useState<'pick' | 'note'>('pick');
  const [reorderBanner, setReorderBanner] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('inside');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // --- Tab 2: Nama Chocolate State (4x10 Tray, 1/2/5 Flavours) ---
  const [namaSplit, setNamaSplit] = useState<NamaSplit>(() => savedDraft?.namaSplit ?? 2);
  const [namaSections, setNamaSections] = useState<Array<string | null>>(() => {
    const split = savedDraft?.namaSplit ?? 2;
    if (savedDraft?.namaSections) {
      return normalizeSlotArray(savedDraft.namaSections, split);
    }
    return [...DEFAULT_NAMA_SECTIONS[split]];
  });
  const [namaSelectedSection, setNamaSelectedSection] = useState<number>(-1);
  const [namaNoAlcohol, setNamaNoAlcohol] = useState(false);
  const [namaNoNuts, setNamaNoNuts] = useState(false);
  const [namaGiftNote, setNamaGiftNote] = useState(() => savedDraft?.namaGiftNote ?? '');
  const [namaAdded, setNamaAdded] = useState(false);
  const [namaStatus, setNamaStatus] = useState<string | null>(null);

  // --- Tab 3: Mendiants State (10-Coin Interactive Customizer) ---
  const [mendiantInitDone, setMendiantInitDone] = useState(false);
  const [mendiantSlots, setMendiantSlots] = useState<Array<string | null>>(() =>
    savedDraft?.mendiantSlots
      ? normalizeSlotArray(savedDraft.mendiantSlots, 10)
      : Array(10).fill(null)
  );
  const [mendiantSelectedSlot, setMendiantSelectedSlot] = useState<number>(-1);
  const [mendiantNoNuts, setMendiantNoNuts] = useState(false);
  const [mendiantGiftNote, setMendiantGiftNote] = useState(() => savedDraft?.mendiantGiftNote ?? '');
  const [mendiantAdded, setMendiantAdded] = useState(false);
  const [mendiantStatus, setMendiantStatus] = useState<string | null>(null);
  const [mendiantDragSlot, setMendiantDragSlot] = useState<number | null>(null);

  // --- Tab 4: Mix Hamper (16 pralines + 8 custom mendiants) State ---
  const [mixSlots, setMixSlots] = useState<Array<string | null>>(() =>
    savedDraft?.mixSlots ? normalizeSlotArray(savedDraft.mixSlots, 16) : Array(16).fill(null)
  );
  const [mixMendiantSlots, setMixMendiantSlots] = useState<Array<string | null>>(() =>
    savedDraft?.mixMendiantSlots
      ? normalizeSlotArray(savedDraft.mixMendiantSlots, 8)
      : Array(8).fill(null)
  );
  const [mixSelectedTarget, setMixSelectedTarget] = useState<MixTarget>(null);
  const [mixPickerTab, setMixPickerTab] = useState<'praline' | 'mendiant'>('praline');
  const [mixNoAlcohol, setMixNoAlcohol] = useState(false);
  const [mixNoNuts, setMixNoNuts] = useState(false);
  const [mixQuickFilter, setMixQuickFilter] = useState<
    'all' | 'best' | 'hand_painted' | 'classic'
  >('all');
  const [mixGiftNote, setMixGiftNote] = useState(() => savedDraft?.mixGiftNote ?? '');
  const [mixStatus, setMixStatus] = useState<string | null>(null);
  const [mixAdded, setMixAdded] = useState(false);
  const [mixDragPralineSlot, setMixDragPralineSlot] = useState<number | null>(null);
  const [mixDragMendiantSlot, setMixDragMendiantSlot] = useState<number | null>(null);

  const announceStatus = (msg: string) => {
    setStatusMessage(msg);
  };

  useEffect(() => {
    void refreshStock();
  }, [refreshStock]);

  useEffect(() => {
    if (!allPralines.length) return;
    let alive = true;
    void preloadPralinePhotos(allPralines.map((f) => f.id)).then((updated) => {
      if (alive && updated) setSpriteVersion((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, [allPralines]);

  // Preselect Nama split when arriving via ?package=nama-5-flavours or ?package=nama-signature
  useEffect(() => {
    const pkg = searchParams.get('package');
    if (pkg === 'nama-5-flavours') {
      setNamaSplit(5);
      setNamaSections([...DEFAULT_NAMA_SECTIONS[5]]);
      setNamaSelectedSection(-1);
    } else if (pkg === 'nama-signature') {
      setNamaSplit(1);
      setNamaSections([...DEFAULT_NAMA_SECTIONS[1]]);
      setNamaSelectedSection(-1);
    }
  }, [searchParams]);

  // Pre-fill or validate saved Mendiants 10-coin tray once DB mendiantCoins load
  useEffect(() => {
    if (mendiantInitDone || mendiantCoins.length === 0) return;
    const pkg = searchParams.get('package');
    if (pkg === 'mendiant-dark-milk-10' || pkg === 'mendiant-assorted-10') {
      const mode = pkg === 'mendiant-dark-milk-10' ? 'dark_milk' : 'assorted';
      setMendiantSlots(buildPresetCoins(10, mendiantCoins, mode, cartSkuUsage));
      setMendiantInitDone(true);
      return;
    }
    if (savedDraft?.mendiantSlots) {
      const validIds = new Set(mendiantCoins.map((c) => c.id));
      setMendiantSlots(
        normalizeSlotArray(savedDraft.mendiantSlots, 10).map((id) =>
          id && validIds.has(id) ? id : null
        )
      );
      setMendiantInitDone(true);
      return;
    }
    setMendiantSlots(buildPresetCoins(10, mendiantCoins, 'assorted', cartSkuUsage));
    setMendiantInitDone(true);
  }, [mendiantInitDone, mendiantCoins, searchParams, cartSkuUsage, savedDraft]);

  // Hydrate Praline Box from ?reorder=1, ?package=<id>, ?flavour=<id>, saved draft, or default empty 12-piece box
  useEffect(() => {
    if (!data || initialized) return;

    // Sanitize saved mix hamper SKUs against loaded catalog once
    if (savedDraft?.mixSlots) {
      setMixSlots(
        normalizeSlotArray(savedDraft.mixSlots, 16).map((id) => {
          const sku = id ? skusById[id] : undefined;
          return sku && (sku.skuType === 'art_praline' || sku.skuType === 'passion_praline')
            ? id
            : null;
        })
      );
    }
    if (savedDraft?.mixMendiantSlots) {
      setMixMendiantSlots(
        normalizeSlotArray(savedDraft.mixMendiantSlots, 8).map((id) => {
          const sku = id ? skusById[id] : undefined;
          return sku && sku.skuType === 'mendiant_coin' ? id : null;
        })
      );
    }

    // 1. Reorder draft mode (?reorder=1)
    if (searchParams.get('reorder') === '1') {
      try {
        const raw = sessionStorage.getItem('la_reorder_draft');
        if (raw) {
          const draft = JSON.parse(raw) as ReorderDraft;
          const draftBoxId = draft.boxId || draft.boxTemplateId || '';
          const targetBox = boxesById[draftBoxId] || boxesById['p12'] || data.boxes[0];
          if (targetBox) {
            const rawSlots = Array.isArray(draft.slots) ? draft.slots : [];
            const usage: Record<string, number> = {};
            const hydratedSlots: Array<string | null> = targetBox.slots.map((slot, idx) => {
              const sid = rawSlots[idx] || null;
              if (!sid) return null;
              const sku = skusById[sid];
              if (!sku || !fitsSlot(slot.shape, sku)) return null;
              const avail = sku.available - (cartSkuUsage[sid] || 0) - (usage[sid] || 0);
              if (avail < 1) return null;
              usage[sid] = (usage[sid] || 0) + 1;
              return sid;
            });

            const firstEmptyIdx = hydratedSlots.findIndex((s) => !s);
            const draftTheme = draft.theme || draft.themeId || 'classic';
            const draftTopper = draft.topper || draft.topperId || 'none';
            const draftNote = (draft.message ?? draft.giftNote ?? '').toString();

            setSourcePackageId(draft.catalogPackageId || null);
            setSourcePackageTitle(draft.title || null);
            setSourcePackagePrice(
              typeof draft.unitPriceIdr === 'number' ? draft.unitPriceIdr : null
            );
            setDesign({
              boxId: targetBox.id,
              theme: themesById[draftTheme] ? draftTheme : 'classic',
              slots: hydratedSlots,
              topper: targetBox.topper ? draftTopper : 'none',
              topperText: (draft.topperText || '').toString(),
              message: draftNote,
            });
            setTopperManuallySet(true);
            if (firstEmptyIdx >= 0) {
              setSelectedSlot(firstEmptyIdx);
              setReorderBanner('Your past box is loaded. Pick a replacement for the empty space.');
            } else {
              setSelectedSlot(-1);
              setReorderBanner('Your past box is loaded and ready to add to your bag.');
            }
            setInitialized(true);
            return;
          }
        }
      } catch {
        /* ignore malformed reorder draft and continue to default */
      }
    }

    // 2. Catalog package mode (?package=<id>)
    const pkgId = searchParams.get('package');
    const pkg = pkgId ? data.packages.find((p) => p.id === pkgId && p.boxTemplateId) : null;
    if (pkg && pkg.boxTemplateId && boxesById[pkg.boxTemplateId]) {
      const targetBox = boxesById[pkg.boxTemplateId];
      const baseSlots = (pkg.defaultSlots || Array(targetBox.slots.length).fill(null)).slice(
        0,
        targetBox.slots.length
      );
      while (baseSlots.length < targetBox.slots.length) baseSlots.push(null);

      const usage: Record<string, number> = {};
      const safeSlots: Array<string | null> = baseSlots.map((sid, i) => {
        if (!sid) return null;
        const sku = skusById[sid];
        if (!sku || !fitsSlot(targetBox.slots[i].shape, sku)) return null;
        const avail = sku.available - (cartSkuUsage[sid] || 0) - (usage[sid] || 0);
        if (avail < 1) return null;
        usage[sid] = (usage[sid] || 0) + 1;
        return sid;
      });

      const pkgTopper = pkg.topperId || 'none';
      setSourcePackageId(pkg.id);
      setSourcePackageTitle(pkg.name);
      setSourcePackagePrice(pkg.priceIdr);
      setDesign({
        boxId: targetBox.id,
        theme: pkg.themeId || 'classic',
        slots: safeSlots,
        topper: targetBox.topper ? pkgTopper : 'none',
        topperText: '',
        message: '',
      });
      setTopperManuallySet(pkgTopper !== 'none');
      const firstEmpty = safeSlots.findIndex((s) => !s);
      if (firstEmpty >= 0) {
        setSelectedSlot(firstEmpty);
        setReorderBanner(
          'One or more flavours in this box are out of stock today. Pick a replacement for the empty space.'
        );
      }
      setInitialized(true);
      return;
    }

    // 3. Single flavour highlight mode (?flavour=<id>)
    const flavourId = searchParams.get('flavour');
    const requestedFlavor = flavourId ? skusById[flavourId] : undefined;

    // 4. Saved localStorage draft (used when no ?reorder=1, ?package=<box>, or ?flavour= overrides)
    if (!flavourId && savedDraft?.design) {
      const savedBoxId = savedDraft.design.boxId || '';
      const hasSavedBox = Boolean(boxesById[savedBoxId]);
      const targetBox = boxesById[savedBoxId] || boxesById['p12'] || data.boxes[0];
      if (targetBox) {
        const rawSlots = normalizeSlotArray(savedDraft.design.slots, targetBox.slots.length);
        const usage: Record<string, number> = {};
        let droppedOutOfStock = false;
        const safeSlots: Array<string | null> = targetBox.slots.map((slot, i) => {
          const sid = rawSlots[i];
          if (!sid) return null;
          const sku = skusById[sid];
          if (!sku || !fitsSlot(slot.shape, sku)) return null;
          const avail = sku.available - (cartSkuUsage[sid] || 0) - (usage[sid] || 0);
          if (avail < 1) {
            droppedOutOfStock = true;
            return null;
          }
          usage[sid] = (usage[sid] || 0) + 1;
          return sid;
        });

        const savedTheme = savedDraft.design.theme || 'classic';
        const rawTopper = savedDraft.design.topper || 'none';
        const validTopper =
          targetBox.topper && data.toppers.some((t) => t.id === rawTopper) ? rawTopper : 'none';
        const savedTopperText = (savedDraft.design.topperText || '').slice(0, 22);
        const savedMessage = (savedDraft.design.message || '').slice(0, 250);

        if (hasSavedBox && savedDraft.sourcePackageId) {
          setSourcePackageId(savedDraft.sourcePackageId);
          setSourcePackageTitle(savedDraft.sourcePackageTitle || null);
          setSourcePackagePrice(savedDraft.sourcePackagePrice ?? null);
        } else {
          setSourcePackageId(null);
          setSourcePackageTitle(null);
          setSourcePackagePrice(null);
        }

        setDesign({
          boxId: targetBox.id,
          theme: themesById[savedTheme] ? savedTheme : 'classic',
          slots: safeSlots,
          topper: validTopper,
          topperText: savedTopperText,
          message: savedMessage,
        });
        setTopperManuallySet(validTopper !== 'none');
        if (droppedOutOfStock) {
          const firstEmpty = safeSlots.findIndex((s) => !s);
          if (firstEmpty >= 0) setSelectedSlot(firstEmpty);
          setReorderBanner(
            'One or more flavours from your saved draft are out of stock today. Pick a replacement for the empty space.'
          );
        }
        setInitialized(true);
        return;
      }
    }

    let defaultBox = boxesById['p12'] || data.boxes[0];
    if (requestedFlavor) {
      const preferredP12 = boxesById['p12'];
      if (preferredP12 && preferredP12.slots.some((s) => fitsSlot(s.shape, requestedFlavor))) {
        defaultBox = preferredP12;
      } else {
        defaultBox =
          data.boxes.find((b) => b.slots.some((s) => fitsSlot(s.shape, requestedFlavor))) ||
          defaultBox;
      }
    }

    if (defaultBox) {
      const initialSlots: Array<string | null> = Array(defaultBox.slots.length).fill(null);
      let firstPlacedSlot = -1;

      if (requestedFlavor) {
        const availTotal = Math.max(
          0,
          requestedFlavor.available - (cartSkuUsage[requestedFlavor.id] || 0)
        );
        if (availTotal > 0) {
          const maxSeed = Math.min(2, availTotal);
          let placed = 0;
          defaultBox.slots.forEach((slot, i) => {
            if (placed >= maxSeed || !fitsSlot(slot.shape, requestedFlavor)) return;
            initialSlots[i] = requestedFlavor.id;
            if (firstPlacedSlot < 0) firstPlacedSlot = i;
            placed += 1;
          });
          setStatusMessage(
            `${requestedFlavor.name} placed in your box. Fill the remaining spaces below.`
          );
        } else {
          setStatusMessage(
            `${requestedFlavor.name} is currently out of stock today. Choose another flavour below.`
          );
        }
      }

      setDesign({
        boxId: defaultBox.id,
        theme: 'classic',
        slots: initialSlots,
        topper: 'none',
        topperText: '',
        message: '',
      });
      if (firstPlacedSlot >= 0) {
        setSelectedSlot(-1);
      }
      setInitialized(true);
    }
  }, [data, initialized, searchParams, boxesById, themesById, skusById, cartSkuUsage, savedDraft]);

  // Persist customizer draft across reloads once initial hydration finishes
  useEffect(() => {
    if (!initialized) return;
    try {
      const payload: CustomizerDraft = {
        version: 1,
        activeTab,
        design,
        sourcePackageId,
        sourcePackageTitle,
        sourcePackagePrice,
        namaSplit,
        namaSections,
        namaGiftNote,
        mendiantSlots,
        mendiantGiftNote,
        mixSlots,
        mixMendiantSlots,
        mixGiftNote,
      };
      localStorage.setItem(CUSTOMIZER_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      /* ignore private mode or storage quota errors */
    }
  }, [
    initialized,
    activeTab,
    design,
    sourcePackageId,
    sourcePackageTitle,
    sourcePackagePrice,
    namaSplit,
    namaSections,
    namaGiftNote,
    mendiantSlots,
    mendiantGiftNote,
    mixSlots,
    mixMendiantSlots,
    mixGiftNote,
  ]);

  // Click anywhere outside [data-keep-slot="true"] clears slot/section selection across ALL 4 tabs
  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (
        selectedSlot < 0 &&
        !swapMode &&
        namaSelectedSection < 0 &&
        mendiantSelectedSlot < 0 &&
        !mixSelectedTarget
      ) {
        return;
      }
      const target = e.target as Element | null;
      if (target?.closest('[data-keep-slot="true"]')) return;
      // Do not clear selection on pointerdown of interactive buttons/controls,
      // otherwise collapsing the selection strip shifts layout before click fires.
      if (target?.closest('button, a, input, select, textarea, label')) return;
      setSelectedSlot(-1);
      setSwapMode(false);
      setNamaSelectedSection(-1);
      setMendiantSelectedSlot(-1);
      setMixSelectedTarget(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [selectedSlot, swapMode, namaSelectedSection, mendiantSelectedSlot, mixSelectedTarget]);

  // Close Box Dropdown or Filter Popover on outside pointerdown or Escape
  useEffect(() => {
    if (!boxDropdownOpen && !filterPopoverOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (boxDropdownOpen && boxDropdownRef.current && !boxDropdownRef.current.contains(target)) {
        setBoxDropdownOpen(false);
      }
      if (
        filterPopoverOpen &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(target)
      ) {
        setFilterPopoverOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBoxDropdownOpen(false);
        setFilterPopoverOpen(false);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [boxDropdownOpen, filterPopoverOpen]);

  // Focus management and Escape / focus trap for Preview Box modal
  useEffect(() => {
    if (previewOpen) {
      wasPreviewOpenRef.current = true;
      const timer = setTimeout(() => previewCloseBtnRef.current?.focus(), 0);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setPreviewOpen(false);
          return;
        }
        if (e.key === 'Tab' && previewDialogRef.current) {
          const focusable = Array.from(
            previewDialogRef.current.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          ).filter((el) => el.offsetParent !== null);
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
        }
      };
      window.addEventListener('keydown', onKey);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', onKey);
      };
    } else if (wasPreviewOpenRef.current) {
      wasPreviewOpenRef.current = false;
      previewTriggerRef.current?.focus();
    }
  }, [previewOpen]);

  const box = boxesById[design.boxId] || data?.boxes[0];
  const theme = themesById[box?.themable ? design.theme : 'classic'] || data?.themes[0];

  const thumbs = useMemo(() => {
    const map: Record<string, string> = {};
    allPralines.forEach((f) => {
      map[f.id] = pralineThumbnail(f, 112, spriteVersion);
    });
    return map;
  }, [allPralines, spriteVersion]);

  const currentBoxCounts = useMemo(() => {
    const c: Record<string, number> = {};
    design.slots.forEach((id) => {
      if (id) c[id] = (c[id] || 0) + 1;
    });
    return c;
  }, [design.slots]);

  const namaSectionCounts = useMemo(() => {
    const c: Record<string, number> = {};
    namaSections.forEach((id) => {
      if (id) c[id] = (c[id] || 0) + 1;
    });
    return c;
  }, [namaSections]);

  const mendiantCounts = useMemo(() => {
    const c: Record<string, number> = {};
    mendiantSlots.forEach((id) => {
      if (id) c[id] = (c[id] || 0) + 1;
    });
    return c;
  }, [mendiantSlots]);

  const mixCounts = useMemo(() => {
    const c: Record<string, number> = {};
    mixSlots.forEach((id) => {
      if (id) c[id] = (c[id] || 0) + 1;
    });
    return c;
  }, [mixSlots]);

  const mixMendiantCounts = useMemo(() => {
    const c: Record<string, number> = {};
    mixMendiantSlots.forEach((id) => {
      if (id) c[id] = (c[id] || 0) + 1;
    });
    return c;
  }, [mixMendiantSlots]);

  const availableShapesInBox = useMemo(() => {
    if (!box) return [];
    const present = new Set(box.slots.map((s) => s.shape));
    return SHAPE_FILTER_ORDER.filter((sh) => present.has(sh));
  }, [box]);

  // Reset shape quickFilter if switching to a box that does not have that shape
  useEffect(() => {
    if (
      quickFilter !== 'all' &&
      quickFilter !== 'best' &&
      quickFilter !== 'hand_painted' &&
      quickFilter !== 'classic' &&
      !availableShapesInBox.includes(quickFilter)
    ) {
      setQuickFilter('all');
    }
  }, [availableShapesInBox, quickFilter]);

  const remainingStockFor = (skuId: string) => {
    const sku = skusById[skuId];
    if (!sku) return 0;
    return Math.max(
      0,
      sku.available - (cartSkuUsage[skuId] || 0) - (currentBoxCounts[skuId] || 0)
    );
  };

  const remainingStockForMendiant = (skuId: string) => {
    const sku = skusById[skuId];
    if (!sku) return 0;
    return Math.max(
      0,
      sku.available - (cartSkuUsage[skuId] || 0) - (mendiantCounts[skuId] || 0)
    );
  };

  const remainingStockForMixPraline = (skuId: string) => {
    const sku = skusById[skuId];
    if (!sku) return 0;
    return Math.max(0, sku.available - (cartSkuUsage[skuId] || 0) - (mixCounts[skuId] || 0));
  };

  const remainingStockForMixMendiant = (skuId: string) => {
    const sku = skusById[skuId];
    if (!sku) return 0;
    return Math.max(
      0,
      sku.available - (cartSkuUsage[skuId] || 0) - (mixMendiantCounts[skuId] || 0)
    );
  };

  const handleSelectProductTab = (tab: ProductTab) => {
    setActiveTab(tab);
    setSearchParams({ type: tab }, { replace: true });
    setSelectedSlot(-1);
    setSwapMode(false);
    setNamaSelectedSection(-1);
    setMendiantSelectedSlot(-1);
    setMixSelectedTarget(null);
    setBoxDropdownOpen(false);
    setFilterPopoverOpen(false);
    setOrderStep('pick');
  };

  if (loading || !data || !box || !theme) {
    return (
      <div className="min-h-[65vh] bg-canvas flex items-center justify-center px-5 py-20 text-center">
        <p className="text-[16px] text-muted-foreground">Loading gift box builder...</p>
      </div>
    );
  }

  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';
  const darkFocusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2 focus-visible:ring-offset-primary';

  function renderCheckbox(label: string, checked: boolean, onChange: (val: boolean) => void) {
    return (
      <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer text-[15px] text-foreground select-none">
        <span className="relative inline-flex items-center justify-center w-5 h-5 shrink-0">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className={`peer appearance-none w-5 h-5 rounded-sm border border-muted-foreground bg-card checked:bg-primary checked:border-primary cursor-pointer ${focusRing}`}
          />
          <span
            className="pointer-events-none absolute text-secondary text-[13px] font-bold leading-none opacity-0 peer-checked:opacity-100"
            aria-hidden="true"
          >
            &#10003;
          </span>
        </span>
        <span>{label}</span>
      </label>
    );
  }

  // --- Tab 1: Praline Box derived values (UNIFIED 23 PRALINES) ---
  const selSlotObj = selectedSlot >= 0 ? box.slots[selectedSlot] : null;
  const selFlavorId = selectedSlot >= 0 ? design.slots[selectedSlot] : null;
  const selFlavor = selFlavorId ? skusById[selFlavorId] : null;
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredFlavors: SkuItem[] = sortFlavorsBestFirst(
    allPralines.filter((f) => {
      if (noAlcohol && f.alcohol) return false;
      if (noNuts && f.nuts) return false;
      if (normalizedSearch) {
        const lineLabel =
          f.skuType === 'passion_praline' ? 'classic' : 'hand painted hand-painted';
        const haystack =
          `${f.name} ${shapeDisplayLabel(f.shape)} ${lineLabel} ${f.description}`.toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      if (selSlotObj) {
        return fitsSlot(selSlotObj.shape, f);
      }
      if (quickFilter === 'best') return Boolean(f.isBestSeller);
      if (quickFilter === 'hand_painted') return f.skuType === 'art_praline';
      if (quickFilter === 'classic') return f.skuType === 'passion_praline';
      if (quickFilter !== 'all') return fitsSlot(quickFilter, f);
      return true;
    })
  );

  const filledCount = design.slots.filter(Boolean).length;
  const totalSlots = box.slots.length;
  const remainingCount = Math.max(0, totalSlots - filledCount);
  const progressPct = totalSlots > 0 ? Math.round((filledCount / totalSlots) * 100) : 0;
  const activePrice = sourcePackageId && sourcePackagePrice ? sourcePackagePrice : box.price;

  function placeFlavor(slotIdx: number, flavorId: string, advanceSelection = false) {
    if (!box) return;
    const flavor = skusById[flavorId];
    const slot = box.slots[slotIdx];
    if (!flavor || !slot || !fitsSlot(slot.shape, flavor)) {
      announceStatus(
        `${flavor?.name || 'This chocolate'} does not fit a ${shapeDisplayLabel(slot?.shape).toLowerCase()} space.`
      );
      return;
    }

    const replacingSame = design.slots[slotIdx] === flavorId;
    const needed = replacingSame ? 0 : 1;
    if (remainingStockFor(flavorId) < needed) {
      announceStatus(`${flavor.name} is out of stock today.`);
      return;
    }

    const nextSlots = [...design.slots];
    nextSlots[slotIdx] = flavorId;
    setDesign((prev) => ({ ...prev, slots: nextSlots }));
    setJustAdded(false);
    setSwapMode(false);
    announceStatus(`Placed ${flavor.name} in Space ${slotIdx + 1}.`);

    if (advanceSelection) {
      const nextSameEmpty = nextSlots.findIndex(
        (val, i) => i !== slotIdx && !val && fitsSlot(box.slots[i].shape, flavor)
      );
      if (nextSameEmpty >= 0 && remainingStockFor(flavorId) - needed > 0) {
        setSelectedSlot(nextSameEmpty);
      } else {
        setSelectedSlot(-1);
      }
    }
  }

  function clearSlot(slotIdx: number) {
    if (!box || !design.slots[slotIdx]) return;
    const removedName = skusById[design.slots[slotIdx]!]?.name || 'chocolate';
    const nextSlots = [...design.slots];
    nextSlots[slotIdx] = null;
    setDesign((prev) => ({ ...prev, slots: nextSlots }));
    setJustAdded(false);
    setSwapMode(false);
    announceStatus(`Removed ${removedName} from Space ${slotIdx + 1}.`);
  }

  function moveOrSwapSlots(a: number, b: number) {
    if (!box || a === b) return;
    const fa = design.slots[a] ? skusById[design.slots[a]!] : null;
    const fb = design.slots[b] ? skusById[design.slots[b]!] : null;
    if (!fa) return;
    if (!fitsSlot(box.slots[b].shape, fa)) {
      announceStatus(`${fa.name} does not fit Space ${b + 1}.`);
      return;
    }
    if (fb && !fitsSlot(box.slots[a].shape, fb)) {
      announceStatus(`${fb.name} does not fit Space ${a + 1}.`);
      return;
    }
    const nextSlots = [...design.slots];
    nextSlots[b] = fa.id;
    nextSlots[a] = fb ? fb.id : null;
    setDesign((prev) => ({ ...prev, slots: nextSlots }));
    setSwapMode(false);
    setJustAdded(false);
    announceStatus(
      fb
        ? `Swapped Space ${a + 1} (${fa.name}) and Space ${b + 1} (${fb.name}).`
        : `Moved ${fa.name} to Space ${b + 1}.`
    );
  }

  function handleSelectCanvasSlot(idx: number) {
    if (!box) return;
    if (idx < 0) {
      setSelectedSlot(-1);
      setSwapMode(false);
      return;
    }
    if (swapMode && selectedSlot >= 0) {
      if (idx === selectedSlot) {
        setSwapMode(false);
        return;
      }
      moveOrSwapSlots(selectedSlot, idx);
      setSelectedSlot(-1);
      return;
    }
    setSelectedSlot(idx);
    setSwapMode(false);
  }

  function handleFlavorClick(flavor: SkuItem) {
    if (!box) return;
    if (remainingStockFor(flavor.id) <= 0) {
      announceStatus(`${flavor.name} is out of stock today.`);
      return;
    }
    if (selectedSlot >= 0 && fitsSlot(box.slots[selectedSlot].shape, flavor)) {
      placeFlavor(selectedSlot, flavor.id, true);
      return;
    }
    const firstEmpty = design.slots.findIndex(
      (val, i) => !val && fitsSlot(box.slots[i].shape, flavor)
    );
    if (firstEmpty >= 0) {
      placeFlavor(firstEmpty, flavor.id, false);
    } else {
      announceStatus(
        `All ${shapeDisplayLabel(flavor.shape).toLowerCase()} spaces are filled. Click a space in the box to replace it.`
      );
    }
  }

  function handleAutoFillEmpty() {
    if (!box) return;
    const nextSlots = [...design.slots];
    const usage: Record<string, number> = {};
    nextSlots.forEach((id) => {
      if (id) usage[id] = (usage[id] || 0) + 1;
    });

    const pool = sortFlavorsBestFirst(
      allPralines.filter((f) => !(noAlcohol && f.alcohol) && !(noNuts && f.nuts))
    );

    let added = 0;
    box.slots.forEach((slot, i) => {
      if (nextSlots[i]) return;
      const cands = pool.filter(
        (f) =>
          fitsSlot(slot.shape, f) &&
          f.available - (cartSkuUsage[f.id] || 0) - (usage[f.id] || 0) >= 1
      );
      if (!cands.length) return;
      const minUsed = Math.min(...cands.map((f) => usage[f.id] || 0));
      const least = cands.filter((f) => (usage[f.id] || 0) === minUsed);
      const pick = least[0];
      nextSlots[i] = pick.id;
      usage[pick.id] = (usage[pick.id] || 0) + 1;
      added += 1;
    });

    if (added === 0) {
      announceStatus(
        remainingCount === 0
          ? 'Your box is already full.'
          : 'No matching in-stock flavours are available with the current filters.'
      );
      return;
    }

    setDesign((prev) => ({ ...prev, slots: nextSlots }));
    setSelectedSlot(-1);
    setSwapMode(false);
    setJustAdded(false);
    announceStatus(`Filled ${added} empty ${added === 1 ? 'space' : 'spaces'}.`);
  }

  function handleClearBox() {
    if (!box) return;
    setDesign((prev) => ({ ...prev, slots: Array(box.slots.length).fill(null) }));
    setSelectedSlot(-1);
    setSwapMode(false);
    setJustAdded(false);
    announceStatus('All spaces cleared.');
  }

  function handleChangeBox(newBoxId: string) {
    if (newBoxId === design.boxId) return;
    const nextBox = boxesById[newBoxId];
    if (!nextBox) return;

    setSourcePackageId(null);
    setSourcePackageTitle(null);
    setSourcePackagePrice(null);
    setReorderBanner(null);
    setJustAdded(false);
    setSwapMode(false);
    setSelectedSlot(-1);
    setQuickFilter('all');
    setOrderStep('pick');

    const leftovers = design.slots.filter((x): x is string => Boolean(x));
    const nextSlots: Array<string | null> = Array(nextBox.slots.length).fill(null);
    nextBox.slots.forEach((s, i) => {
      const k = leftovers.findIndex((id) => fitsSlot(s.shape, skusById[id]));
      if (k >= 0) nextSlots[i] = leftovers.splice(k, 1)[0];
    });

    setDesign((prev) => ({
      ...prev,
      boxId: nextBox.id,
      theme: prev.theme,
      topper: nextBox.topper ? prev.topper : 'none',
      slots: nextSlots,
    }));
    announceStatus(`Switched to ${nextBox.name}.`);
  }

  function handleChangeTheme(themeId: string) {
    if (!box || !data) return;
    let nextTopper = design.topper;
    if (!topperManuallySet && box.topper) {
      const mappedTopperId = DEFAULT_TOPPER_FOR_THEME[themeId] ?? themeId;
      if (mappedTopperId === 'none') {
        nextTopper = 'none';
      } else {
        const matchingTopper = data.toppers.find((tp) => tp.id === mappedTopperId);
        if (matchingTopper) {
          const tpAvail = matchingTopper.skuId
            ? (skusById[matchingTopper.skuId]?.available ?? 0) -
              (cartSkuUsage[matchingTopper.skuId] || 0)
            : 1;
          nextTopper = tpAvail > 0 ? matchingTopper.id : design.topper;
        }
      }
    }
    setDesign((prev) => ({ ...prev, theme: themeId, topper: nextTopper }));
  }

  async function openPreviewModal(tab: PreviewTab = 'inside') {
    setPreviewOpen(true);
    setPreviewTab(tab);
    setPreviewLoading(true);
    setPreviewUrl(null);
    if (!data) {
      setPreviewLoading(false);
      return;
    }
    try {
      let url = '';
      if (activeTab === 'praline') {
        const engine = canvasRef.current?.getEngine();
        if (!engine || !box || !theme) {
          setPreviewLoading(false);
          return;
        }
        if (tab === 'inside') url = await renderInsideBoxView(engine, box, theme);
        else if (tab === 'presentation') url = await renderGiftPresentationView(engine, box, theme);
        else url = await renderTastingCardView(engine, box, theme, data.toppers, skusById, design);
      } else if (activeTab === 'nama') {
        const boxTitle = `Custom Nama Chocolate (${namaSplit === 1 ? '1 Flavour' : `${namaSplit} Flavours`})`;
        url = await renderCustomTrayPreview({
          kind: 'nama',
          tab,
          boxTitle,
          priceIdr: namaUnitPrice,
          namaSections,
          composition: {
            boxTitle,
            subtitle: '5 x 10 Tray (50 Cubes)',
            priceIdr: namaUnitPrice,
            filled: namaFilledCount,
            total: namaSplit,
            unitLabel: 'sections',
            items: namaSections.map((id, idx) => {
              const fl = id ? NAMA_BY_ID[id] : null;
              return {
                name: fl ? fl.name : `Section ${idx + 1} (Empty)`,
                qtyText: `${cubesPerSection} cubes`,
                flags: fl?.alcohol ? 'alcohol' : fl?.nuts ? 'nuts' : '',
              };
            }),
            giftNote: namaGiftNote,
          },
        });
      } else if (activeTab === 'mendiants') {
        const boxTitle = 'Custom Mendiant Coins Box (10 pcs)';
        url = await renderCustomTrayPreview({
          kind: 'mendiants',
          tab,
          boxTitle,
          priceIdr: mendiantPrice,
          mendiantSlots,
          topImageById: MENDIANT_TOP_IMAGE_BY_ID,
          composition: {
            boxTitle,
            subtitle: '2 x 5 Coin Tray (10 pcs)',
            priceIdr: mendiantPrice,
            filled: mendiantFilledCount,
            total: 10,
            unitLabel: 'coins',
            items: mendiantSummaryRows.map(({ coin, n }) => ({
              name: coin.name,
              qtyText: `${n}×`,
              flags: coin.nuts ? 'nuts' : '',
            })),
            giftNote: mendiantGiftNote,
          },
        });
      } else {
        const boxTitle = 'Mixed Pralines & Mendiants Hamper (24 pcs)';
        url = await renderCustomTrayPreview({
          kind: 'mix',
          tab,
          boxTitle,
          priceIdr: mixPrice,
          mixPralineSlots: mixSlots,
          mixMendiantSlots,
          topImageById: MENDIANT_TOP_IMAGE_BY_ID,
          skusById,
          composition: {
            boxTitle,
            subtitle: '16 Pralines + 8 Coins',
            priceIdr: mixPrice,
            filled: mixTotalFilled,
            total: 24,
            unitLabel: 'pieces',
            items: [
              ...mixSummaryRows.map(({ flavor, n }) => ({
                name: flavor.name,
                qtyText: `${n}×`,
                flags: [flavor.alcohol ? 'alcohol' : '', flavor.nuts ? 'nuts' : '']
                  .filter(Boolean)
                  .join(', '),
              })),
              ...mixMendiantSummaryRows.map(({ coin, n }) => ({
                name: coin.name,
                qtyText: `${n}×`,
                flags: coin.nuts ? 'nuts' : '',
              })),
            ],
            giftNote: mixGiftNote,
          },
        });
      }
      setPreviewUrl(url);
    } finally {
      setPreviewLoading(false);
    }
  }

  function handleAddPralineBoxToBag(): boolean {
    if (!box || !data || filledCount < totalSlots) return false;

    const pkgSku = skusById[box.packagingSkuId];
    if (pkgSku && pkgSku.available - (cartSkuUsage[pkgSku.id] || 0) < 1) {
      announceStatus(`${box.name} packaging is currently out of stock today.`);
      return false;
    }

    const consumedSkus: Record<string, number> = { [box.packagingSkuId]: 1 };
    design.slots.forEach((id) => {
      if (id) consumedSkus[id] = (consumedSkus[id] || 0) + 1;
    });
    if (box.topper && design.topper && design.topper !== 'none') {
      const tp = data.toppers.find((t) => t.id === design.topper);
      if (tp?.skuId) consumedSkus[tp.skuId] = (consumedSkus[tp.skuId] || 0) + 1;
    }

    const engine = canvasRef.current?.getEngine();
    const customThumb =
      (engine ? capturePralineBoxThumbnail(engine) : undefined) ||
      (sourcePackageId ? data.packages.find((p) => p.id === sourcePackageId)?.imageUrl : undefined);

    addItem({
      orderSource: sourcePackageId ? 'catalog_swapped' : 'full_custom',
      catalogPackageId: sourcePackageId,
      boxTemplateId: box.id,
      themeId: design.theme,
      topperId: box.topper ? design.topper : 'none',
      topperText: box.topper && design.topper === 'custom' ? design.topperText.trim() : null,
      giftNote: design.message.trim() || null,
      title: sourcePackageTitle ? `${sourcePackageTitle} (Custom)` : `Custom ${box.name}`,
      subtitle: `${theme.name}, ${filledCount} chocolates`,
      imageUrl: customThumb,
      qty: 1,
      unitPriceIdr: activePrice,
      slots: design.slots,
      consumedSkus,
    });

    setJustAdded(true);
    announceStatus('Added to your bag.');
    return true;
  }

  // --- Tab 2: Nama Chocolate values & actions ---
  const hasCognac = namaSections.some((s) => s === 'cognac');
  const namaBasePrice = namaSplit === 5 ? 250000 : 230000;
  const namaUnitPrice = namaBasePrice + (hasCognac ? 50000 : 0);
  const namaSkuId = hasCognac
    ? 'nama-cognac-box'
    : namaSplit === 5
      ? 'nama-5-flavours-box'
      : 'nama-signature-box';
  const namaSku = skusById[namaSkuId];
  const namaAvail = namaSku ? Math.max(0, namaSku.available - (cartSkuUsage[namaSkuId] || 0)) : 0;
  const namaStockInfo = stockDotInfo(namaAvail, namaSku?.reorderLevel ?? 4);
  const namaFilledCount = namaSections.filter(Boolean).length;
  const namaRemainingCount = Math.max(0, namaSplit - namaFilledCount);
  const namaProgressPct = Math.round((namaFilledCount / namaSplit) * 100);
  const cubesPerSection = 50 / namaSplit;

  const filteredNamaFlavours = NAMA_FLAVOURS.filter((f) => {
    if (namaNoAlcohol && f.alcohol) return false;
    if (namaNoNuts && f.nuts) return false;
    if (normalizedSearch) {
      const haystack = `${f.name} ${f.shortName} ${f.note}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) return false;
    }
    return true;
  });

  function handleChangeNamaSplit(nextSplit: NamaSplit) {
    if (nextSplit === namaSplit) return;
    setNamaSplit(nextSplit);
    setNamaSections([...DEFAULT_NAMA_SECTIONS[nextSplit]]);
    setNamaSelectedSection(-1);
    setNamaAdded(false);
    setNamaStatus(
      `Switched to ${nextSplit === 1 ? '1 flavour (50 cubes)' : `${nextSplit} flavours (${nextSplit} x ${50 / nextSplit} cubes)`}.`
    );
  }

  function placeNamaFlavour(sectionIdx: number, flavourId: string, advance = false) {
    const fl = NAMA_BY_ID[flavourId];
    if (!fl) return;
    const next = [...namaSections];
    next[sectionIdx] = flavourId;
    setNamaSections(next);
    setNamaAdded(false);
    setNamaStatus(
      `Set Section ${sectionIdx + 1} of ${namaSplit} (${cubesPerSection} cubes) to ${fl.name}.`
    );
    if (advance) {
      const nextEmpty = next.findIndex((val, i) => i !== sectionIdx && !val);
      setNamaSelectedSection(nextEmpty >= 0 ? nextEmpty : -1);
    }
  }

  function handleNamaFlavourClick(flavour: NamaFlavour) {
    if (namaSelectedSection >= 0 && namaSelectedSection < namaSplit) {
      placeNamaFlavour(namaSelectedSection, flavour.id, true);
      return;
    }
    if (namaSplit === 1) {
      placeNamaFlavour(0, flavour.id, false);
      return;
    }
    const firstEmpty = namaSections.findIndex((val) => !val);
    if (firstEmpty >= 0) {
      placeNamaFlavour(firstEmpty, flavour.id, false);
    } else {
      setNamaStatus('Click a section on the tray first to replace its flavour.');
    }
  }

  function handleNamaReset() {
    setNamaSections([...DEFAULT_NAMA_SECTIONS[namaSplit]]);
    setNamaSelectedSection(-1);
    setNamaAdded(false);
    setNamaStatus('Reset to default Nama selection.');
  }

  function handleNamaClear() {
    setNamaSections(Array(namaSplit).fill(null));
    setNamaSelectedSection(-1);
    setNamaAdded(false);
    setNamaStatus('All sections cleared. Pick flavours from the bar to fill your tray.');
  }

  async function handleAddNamaToBag(): Promise<boolean> {
    if (namaFilledCount < namaSplit || namaAvail <= 0) {
      setNamaStatus(
        namaAvail <= 0
          ? 'This Nama chocolate box is currently out of stock today.'
          : 'Fill every section before adding to your bag.'
      );
      return false;
    }
    const validSections = namaSections.filter((s): s is string => Boolean(s));
    const splitLabel = namaSplit === 1 ? '1 Flavour' : `${namaSplit} Flavours`;
    const title = `Custom Nama Chocolate (${splitLabel}${hasCognac ? ' + Cognac' : ''})`;
    const flavourSummary = validSections
      .map((id) => NAMA_BY_ID[id]?.shortName || id)
      .join(', ');
    const customThumb =
      (await renderNamaBoxThumbnail(validSections)) ||
      (namaSplit === 5 ? '/assets/Box/nama-5-flavours.jpg' : '/assets/Box/nama-signature.jpg');

    addItem({
      orderSource: 'full_custom',
      catalogPackageId: namaSplit === 5 ? 'nama-5-flavours' : 'nama-signature',
      boxTemplateId: null,
      themeId: null,
      topperId: null,
      topperText: null,
      giftNote: namaGiftNote.trim() || null,
      title,
      subtitle: `50 cubes: ${flavourSummary}${hasCognac ? ' (Contains alcohol)' : ''}`,
      imageUrl: customThumb,
      qty: 1,
      unitPriceIdr: namaUnitPrice,
      namaSections: validSections,
      consumedSkus: { [namaSkuId]: 1 },
    });
    setNamaAdded(true);
    setNamaStatus('Added to your bag.');
    return true;
  }

  // --- Tab 3: Mendiants 10-Coin values & actions ---
  const mendiantPrice =
    data.packages.find((p) => p.id === 'mendiant-assorted-10')?.priceIdr ?? 190000;
  const mendiantBoxSku = skusById['box-p10'];
  const mendiantBoxAvail = mendiantBoxSku
    ? Math.max(0, mendiantBoxSku.available - (cartSkuUsage['box-p10'] || 0))
    : 0;
  const mendiantFilledCount = mendiantSlots.filter(Boolean).length;
  const mendiantRemainingCount = Math.max(0, 10 - mendiantFilledCount);
  const mendiantProgressPct = Math.round((mendiantFilledCount / 10) * 100);

  const mendiantCoinsStockValid = Object.entries(mendiantCounts).every(([skuId, qty]) => {
    const sku = skusById[skuId];
    return sku ? sku.available - (cartSkuUsage[skuId] || 0) >= qty : false;
  });
  const mendiantCanAdd =
    mendiantRemainingCount === 0 && mendiantBoxAvail >= 1 && mendiantCoinsStockValid;

  const filteredMendiantCoins = mendiantCoins.filter((coin) => {
    if (mendiantNoNuts && coin.nuts) return false;
    if (normalizedSearch) {
      const haystack = `${coin.name} ${coin.description}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) return false;
    }
    return true;
  });

  function placeMendiantCoin(slotIdx: number, coinId: string, advance = false) {
    const coin = skusById[coinId];
    if (!coin) return;
    const replacingSame = mendiantSlots[slotIdx] === coinId;
    if (!replacingSame && remainingStockForMendiant(coinId) <= 0) {
      setMendiantStatus(`${coin.name} is out of stock today.`);
      return;
    }
    const next = [...mendiantSlots];
    next[slotIdx] = coinId;
    setMendiantSlots(next);
    setMendiantAdded(false);
    setMendiantStatus(`Placed ${coin.name} in Coin ${slotIdx + 1}.`);
    if (advance) {
      const nextEmpty = next.findIndex((val, i) => i !== slotIdx && !val);
      setMendiantSelectedSlot(nextEmpty >= 0 ? nextEmpty : -1);
    }
  }

  function handleMendiantCoinClick(coin: SkuItem) {
    if (remainingStockForMendiant(coin.id) <= 0) {
      setMendiantStatus(`${coin.name} is out of stock today.`);
      return;
    }
    if (mendiantSelectedSlot >= 0) {
      placeMendiantCoin(mendiantSelectedSlot, coin.id, true);
      return;
    }
    const firstEmpty = mendiantSlots.findIndex((val) => !val);
    if (firstEmpty >= 0) {
      placeMendiantCoin(firstEmpty, coin.id, false);
    } else {
      setMendiantStatus('All 10 coin spaces are filled. Click a coin in the tray to replace it.');
    }
  }

  function clearMendiantSlot(slotIdx: number) {
    if (!mendiantSlots[slotIdx]) return;
    const name = skusById[mendiantSlots[slotIdx]!]?.name || 'coin';
    const next = [...mendiantSlots];
    next[slotIdx] = null;
    setMendiantSlots(next);
    setMendiantAdded(false);
    setMendiantStatus(`Removed ${name} from Coin ${slotIdx + 1}.`);
  }

  function swapMendiantSlots(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const next = [...mendiantSlots];
    const tmp = next[toIdx];
    next[toIdx] = next[fromIdx];
    next[fromIdx] = tmp;
    setMendiantSlots(next);
    setMendiantAdded(false);
    setMendiantStatus(`Swapped Coin ${fromIdx + 1} and Coin ${toIdx + 1}.`);
  }

  function handleMendiantPreset(mode: 'assorted' | 'dark_milk' | 'all_dark') {
    const filled = buildPresetCoins(10, mendiantCoins, mode, cartSkuUsage);
    setMendiantSlots(filled);
    setMendiantSelectedSlot(-1);
    setMendiantAdded(false);
    const label =
      mode === 'assorted'
        ? 'Assorted 5 Colours'
        : mode === 'dark_milk'
          ? 'Dark & Milk'
          : 'All Dark';
    setMendiantStatus(`Loaded ${label} preset.`);
  }

  function handleMendiantClear() {
    setMendiantSlots(Array(10).fill(null));
    setMendiantSelectedSlot(-1);
    setMendiantAdded(false);
    setMendiantStatus('All 10 coin spaces cleared.');
  }

  async function handleAddMendiantToBag(): Promise<boolean> {
    if (!mendiantCanAdd) return false;
    const consumedSkus: Record<string, number> = { 'box-p10': 1 };
    mendiantSlots.forEach((id) => {
      if (id) consumedSkus[id] = (consumedSkus[id] || 0) + 1;
    });
    const customThumb =
      (await renderMendiantBoxThumbnail(mendiantSlots, MENDIANT_TOP_IMAGE_BY_ID)) ||
      '/assets/catalog/012-mendiant-box-of-10-pcs.jpg';

    addItem({
      orderSource: 'full_custom',
      catalogPackageId: 'mendiant-assorted-10',
      boxTemplateId: null,
      themeId: null,
      topperId: null,
      topperText: null,
      giftNote: mendiantGiftNote.trim() || null,
      title: 'Custom Mendiant Coins Box (10 pcs)',
      subtitle: '10 custom toasted chocolate coins',
      imageUrl: customThumb,
      qty: 1,
      unitPriceIdr: 190000,
      mendiantSlots: [...mendiantSlots],
      consumedSkus,
    });
    setMendiantAdded(true);
    setMendiantStatus('Added to your bag.');
    return true;
  }

  // --- Tab 4: Mix Hamper (16 pralines + 8 custom mendiants) values & actions ---
  const mixPkg = data.packages.find((p) => p.id === 'mixed-pralines-mendiants');
  const mixPrice = mixPkg?.priceIdr ?? 390000;
  const mixBoxAvail = Math.max(
    0,
    (skusById['box-p24']?.available ?? 0) - (cartSkuUsage['box-p24'] || 0)
  );
  const mixFilledCount = mixSlots.filter(Boolean).length;
  const mixMendiantFilledCount = mixMendiantSlots.filter(Boolean).length;
  const mixTotalFilled = mixFilledCount + mixMendiantFilledCount;
  const mixRemainingPralines = Math.max(0, 16 - mixFilledCount);
  const mixRemainingMendiants = Math.max(0, 8 - mixMendiantFilledCount);
  const mixProgressPct = Math.round((mixTotalFilled / 24) * 100);

  const mixStockValid =
    mixBoxAvail >= 1 &&
    Object.entries(mixCounts).every(([skuId, qty]) => {
      const sku = skusById[skuId];
      return sku ? sku.available - (cartSkuUsage[skuId] || 0) >= qty : false;
    }) &&
    Object.entries(mixMendiantCounts).every(([skuId, qty]) => {
      const sku = skusById[skuId];
      return sku ? sku.available - (cartSkuUsage[skuId] || 0) >= qty : false;
    });

  const mixCanAdd =
    mixRemainingPralines === 0 && mixRemainingMendiants === 0 && mixStockValid;

  const filteredMixFlavors = sortFlavorsBestFirst(
    allPralines.filter((f) => {
      if (mixNoAlcohol && f.alcohol) return false;
      if (mixNoNuts && f.nuts) return false;
      if (normalizedSearch) {
        const lineLabel =
          f.skuType === 'passion_praline' ? 'classic' : 'hand painted hand-painted';
        const haystack =
          `${f.name} ${shapeDisplayLabel(f.shape)} ${lineLabel} ${f.description}`.toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      if (mixQuickFilter === 'best') return Boolean(f.isBestSeller);
      if (mixQuickFilter === 'hand_painted') return f.skuType === 'art_praline';
      if (mixQuickFilter === 'classic') return f.skuType === 'passion_praline';
      return true;
    })
  );

  const filteredMixMendiantCoins = mendiantCoins.filter((coin) => {
    if (mixNoNuts && coin.nuts) return false;
    if (normalizedSearch) {
      const haystack = `${coin.name} ${coin.description}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) return false;
    }
    return true;
  });

  function selectMixTarget(kind: 'praline' | 'mendiant', index: number) {
    if (mixSelectedTarget?.kind === kind && mixSelectedTarget.index === index) {
      setMixSelectedTarget(null);
      return;
    }
    setMixSelectedTarget({ kind, index });
    setMixPickerTab(kind);
  }

  function placeMixFlavor(slotIdx: number, flavorId: string, advance = false) {
    const flavor = skusById[flavorId];
    if (!flavor) return;
    const replacingSame = mixSlots[slotIdx] === flavorId;
    if (!replacingSame && remainingStockForMixPraline(flavorId) <= 0) {
      setMixStatus(`${flavor.name} is out of stock today.`);
      return;
    }
    const next = [...mixSlots];
    next[slotIdx] = flavorId;
    setMixSlots(next);
    setMixAdded(false);
    setMixStatus(`Placed ${flavor.name} in Space P${slotIdx + 1}.`);
    if (advance) {
      const nextEmpty = next.findIndex((val, i) => i !== slotIdx && !val);
      if (nextEmpty >= 0) {
        setMixSelectedTarget({ kind: 'praline', index: nextEmpty });
      } else {
        setMixSelectedTarget(null);
      }
    }
  }

  function placeMixMendiant(coinIdx: number, coinId: string, advance = false) {
    const coin = skusById[coinId];
    if (!coin) return;
    const replacingSame = mixMendiantSlots[coinIdx] === coinId;
    if (!replacingSame && remainingStockForMixMendiant(coinId) <= 0) {
      setMixStatus(`${coin.name} is out of stock today.`);
      return;
    }
    const next = [...mixMendiantSlots];
    next[coinIdx] = coinId;
    setMixMendiantSlots(next);
    setMixAdded(false);
    setMixStatus(`Placed ${coin.name} in Coin M${coinIdx + 1}.`);
    if (advance) {
      const nextEmpty = next.findIndex((val, i) => i !== coinIdx && !val);
      if (nextEmpty >= 0) {
        setMixSelectedTarget({ kind: 'mendiant', index: nextEmpty });
      } else {
        setMixSelectedTarget(null);
      }
    }
  }

  function handleMixFlavorClick(flavor: SkuItem) {
    if (remainingStockForMixPraline(flavor.id) <= 0) {
      setMixStatus(`${flavor.name} is out of stock today.`);
      return;
    }
    if (mixSelectedTarget?.kind === 'praline') {
      placeMixFlavor(mixSelectedTarget.index, flavor.id, true);
      return;
    }
    const firstEmpty = mixSlots.findIndex((val) => !val);
    if (firstEmpty >= 0) {
      placeMixFlavor(firstEmpty, flavor.id, false);
    } else {
      setMixStatus('All 16 praline spaces are filled. Click a praline space to replace it.');
    }
  }

  function handleMixMendiantClick(coin: SkuItem) {
    if (remainingStockForMixMendiant(coin.id) <= 0) {
      setMixStatus(`${coin.name} is out of stock today.`);
      return;
    }
    if (mixSelectedTarget?.kind === 'mendiant') {
      placeMixMendiant(mixSelectedTarget.index, coin.id, true);
      return;
    }
    const firstEmpty = mixMendiantSlots.findIndex((val) => !val);
    if (firstEmpty >= 0) {
      placeMixMendiant(firstEmpty, coin.id, false);
    } else {
      setMixStatus('All 8 mendiant coin spaces are filled. Click a coin space to replace it.');
    }
  }

  function clearMixPralineSlot(slotIdx: number) {
    if (!mixSlots[slotIdx]) return;
    const name = skusById[mixSlots[slotIdx]!]?.name || 'chocolate';
    const next = [...mixSlots];
    next[slotIdx] = null;
    setMixSlots(next);
    setMixAdded(false);
    setMixStatus(`Removed ${name} from Space P${slotIdx + 1}.`);
  }

  function clearMixMendiantSlot(coinIdx: number) {
    if (!mixMendiantSlots[coinIdx]) return;
    const name = skusById[mixMendiantSlots[coinIdx]!]?.name || 'coin';
    const next = [...mixMendiantSlots];
    next[coinIdx] = null;
    setMixMendiantSlots(next);
    setMixAdded(false);
    setMixStatus(`Removed ${name} from Coin M${coinIdx + 1}.`);
  }

  function swapMixPralineSlots(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const next = [...mixSlots];
    const tmp = next[toIdx];
    next[toIdx] = next[fromIdx];
    next[fromIdx] = tmp;
    setMixSlots(next);
    setMixAdded(false);
    setMixStatus(`Swapped Space P${fromIdx + 1} and Space P${toIdx + 1}.`);
  }

  function swapMixMendiantSlots(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const next = [...mixMendiantSlots];
    const tmp = next[toIdx];
    next[toIdx] = next[fromIdx];
    next[fromIdx] = tmp;
    setMixMendiantSlots(next);
    setMixAdded(false);
    setMixStatus(`Swapped Coin M${fromIdx + 1} and Coin M${toIdx + 1}.`);
  }

  function handleMixAutoFillRemaining() {
    const nextPralines = [...mixSlots];
    const pUsage: Record<string, number> = {};
    nextPralines.forEach((id) => {
      if (id) pUsage[id] = (pUsage[id] || 0) + 1;
    });
    const pPool = sortFlavorsBestFirst(
      allPralines.filter((f) => !(mixNoAlcohol && f.alcohol) && !(mixNoNuts && f.nuts))
    );
    let addedP = 0;
    for (let i = 0; i < 16; i += 1) {
      if (nextPralines[i]) continue;
      const cands = pPool.filter(
        (f) => f.available - (cartSkuUsage[f.id] || 0) - (pUsage[f.id] || 0) >= 1
      );
      if (!cands.length) break;
      const minUsed = Math.min(...cands.map((f) => pUsage[f.id] || 0));
      const pick = cands.filter((f) => (pUsage[f.id] || 0) === minUsed)[0];
      nextPralines[i] = pick.id;
      pUsage[pick.id] = (pUsage[pick.id] || 0) + 1;
      addedP += 1;
    }

    const nextMendiants = [...mixMendiantSlots];
    const mUsage: Record<string, number> = {};
    nextMendiants.forEach((id) => {
      if (id) mUsage[id] = (mUsage[id] || 0) + 1;
    });
    const mPool = mendiantCoins.filter((c) => !(mixNoNuts && c.nuts));
    let addedM = 0;
    for (let i = 0; i < 8; i += 1) {
      if (nextMendiants[i]) continue;
      const cands = mPool.filter(
        (c) => c.available - (cartSkuUsage[c.id] || 0) - (mUsage[c.id] || 0) >= 1
      );
      if (!cands.length) break;
      const minUsed = Math.min(...cands.map((c) => mUsage[c.id] || 0));
      const pick = cands.filter((c) => (mUsage[c.id] || 0) === minUsed)[0];
      nextMendiants[i] = pick.id;
      mUsage[pick.id] = (mUsage[pick.id] || 0) + 1;
      addedM += 1;
    }

    if (addedP === 0 && addedM === 0) {
      setMixStatus(
        mixTotalFilled === 24
          ? 'Your hamper is already full.'
          : 'No matching in-stock chocolates are available with the current filters.'
      );
      return;
    }
    setMixSlots(nextPralines);
    setMixMendiantSlots(nextMendiants);
    setMixSelectedTarget(null);
    setMixAdded(false);
    setMixStatus(
      `Filled ${addedP} ${addedP === 1 ? 'praline' : 'pralines'} and ${addedM} mendiant ${addedM === 1 ? 'coin' : 'coins'}.`
    );
  }

  function handleMixClear() {
    setMixSlots(Array(16).fill(null));
    setMixMendiantSlots(Array(8).fill(null));
    setMixSelectedTarget(null);
    setMixAdded(false);
    setMixStatus('All 24 hamper spaces cleared.');
  }

  async function handleAddMixToBag(): Promise<boolean> {
    if (!mixCanAdd) return false;
    const consumedSkus: Record<string, number> = { 'box-p24': 1 };
    mixSlots.forEach((id) => {
      if (id) consumedSkus[id] = (consumedSkus[id] || 0) + 1;
    });
    mixMendiantSlots.forEach((id) => {
      if (id) consumedSkus[id] = (consumedSkus[id] || 0) + 1;
    });
    const customThumb =
      (await renderMixBoxThumbnail(
        mixSlots,
        mixMendiantSlots,
        MENDIANT_TOP_IMAGE_BY_ID,
        skusById
      )) ||
      '/assets/catalog/014-a-box-of-mixed-pralines-mendiants.jpg';

    addItem({
      orderSource: 'full_custom',
      catalogPackageId: 'mixed-pralines-mendiants',
      boxTemplateId: null,
      themeId: null,
      topperId: null,
      topperText: null,
      giftNote: mixGiftNote.trim() || null,
      title: 'Custom Mixed Pralines & Mendiants Hamper (24 pcs)',
      subtitle: '16 custom pralines and 8 custom Mendiant coins',
      imageUrl: customThumb,
      qty: 1,
      unitPriceIdr: mixPrice,
      slots: [...mixSlots],
      mendiantSlots: [...mixMendiantSlots],
      consumedSkus,
    });
    setMixAdded(true);
    setMixStatus('Added to your bag.');
    return true;
  }

  // --- Reusable Studio Picker Tile Renderers (Borderless mockup style) ---
  function renderChocolateTile(
    f: SkuItem,
    opts: {
      inBoxCount: number;
      remaining: number;
      onClick: () => void;
      onDragStart?: (e: React.DragEvent<HTMLButtonElement>) => void;
      onDragEnd?: () => void;
    }
  ) {
    const isOut = opts.remaining <= 0;
    const allergy = allergenText(f);
    const imgSrc = brokenImages[f.id] ? thumbs[f.id] : `/assets/Praline/34/${f.id}.png`;

    return (
      <button
        key={f.id}
        type="button"
        disabled={isOut}
        aria-disabled={isOut}
        draggable={!isOut}
        onDragStart={(e) => {
          if (isOut) {
            e.preventDefault();
            return;
          }
          const sprite = dragSpritesRef.current[`praline:${f.id}`];
          if (sprite && sprite.complete && sprite.naturalWidth > 0) {
            e.dataTransfer.setDragImage(sprite, sprite.clientWidth / 2, sprite.clientHeight / 2);
          } else {
            const img = e.currentTarget.querySelector('img');
            if (img) {
              e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
            }
          }
          opts.onDragStart?.(e);
        }}
        onDragEnd={() => opts.onDragEnd?.()}
        onClick={opts.onClick}
        className={`group relative flex flex-col items-center text-center py-2 px-1 rounded-md transition-opacity ${focusRing} ${
          isOut ? 'opacity-45 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {opts.inBoxCount > 0 && (
          <span
            className="absolute top-1 right-1 z-10 px-1.5 py-0.5 rounded-full bg-[#F3EFE9] text-[#2F140D] text-[11.5px] font-medium tabular-price leading-none"
            aria-label={`${opts.inBoxCount} in box`}
          >
            &times;{opts.inBoxCount}
          </span>
        )}

        <div className="h-[82px] sm:h-[90px] w-full flex items-center justify-center">
          <img
            src={imgSrc}
            alt={f.name}
            onError={() => {
              if (!brokenImages[f.id]) {
                setBrokenImages((prev) => ({ ...prev, [f.id]: true }));
              }
            }}
            className="h-[78px] w-[78px] sm:h-[88px] sm:w-[88px] object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-105 select-none"
            draggable={false}
          />
        </div>

        <span className="mt-2.5 font-display text-[19px] sm:text-[21px] font-normal text-[#2F140D] leading-[1.2]">
          {f.name}
        </span>

        {allergy && (
          <span className="mt-0.5 text-[11.5px] text-[#5C463E] leading-tight">{allergy}</span>
        )}

        {isOut && (
          <span className="mt-0.5 text-[11.5px] text-[#8A2B36] font-medium leading-tight">
            Out of stock
          </span>
        )}
      </button>
    );
  }

  function renderNamaFlavourTile(f: NamaFlavour) {
    const usedCount = namaSectionCounts[f.id] || 0;
    return (
      <button
        key={f.id}
        type="button"
        draggable
        onDragStart={(e) => {
          (window as unknown as { __dragNama?: string }).__dragNama = f.id;
          e.dataTransfer.setData('text/x-nama', f.id);
          e.dataTransfer.setData('text/plain', f.id);
          e.dataTransfer.effectAllowed = 'copy';
          const sprite = dragSpritesRef.current[`nama:${f.id}`];
          if (sprite && sprite.complete && sprite.naturalWidth > 0) {
            e.dataTransfer.setDragImage(sprite, sprite.clientWidth / 2, sprite.clientHeight / 2);
          } else {
            const img = e.currentTarget.querySelector('img');
            if (img) e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
          }
        }}
        onDragEnd={() => {
          delete (window as unknown as { __dragNama?: string }).__dragNama;
        }}
        onClick={() => handleNamaFlavourClick(f)}
        className={`group relative flex flex-col items-center text-center py-2 px-1 rounded-md cursor-grab active:cursor-grabbing ${focusRing}`}
      >
        {usedCount > 0 && (
          <span className="absolute top-1 right-1 z-10 px-1.5 py-0.5 rounded-full bg-[#F3EFE9] text-[#2F140D] text-[11.5px] font-medium tabular-price leading-none">
            &times;{usedCount}
          </span>
        )}

        <div className="h-[82px] sm:h-[90px] w-full flex items-center justify-center">
          <img
            src={`/assets/Nama/34/${f.id}.png`}
            alt={f.name}
            draggable={false}
            className="w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-105 select-none"
          />
        </div>

        <span className="mt-2.5 font-display text-[19px] sm:text-[21px] font-normal text-[#2F140D] leading-[1.2]">
          {f.name}
        </span>

        {f.upcharge > 0 && (
          <span className="mt-0.5 tabular-price text-[11.5px] font-medium text-[#6B232D]">
            +{formatRp(f.upcharge)}
          </span>
        )}
        {f.alcohol && (
          <span className="mt-0.5 text-[11.5px] text-[#5C463E] leading-tight">
            Contains alcohol
          </span>
        )}
        {f.nuts && (
          <span className="mt-0.5 text-[11.5px] text-[#5C463E] leading-tight">Contains nuts</span>
        )}
      </button>
    );
  }

  function renderMendiantCoinTile(
    coin: SkuItem,
    opts: {
      inBoxCount: number;
      remaining: number;
      onClick: () => void;
      onDragStart?: (e: React.DragEvent<HTMLButtonElement>) => void;
      onDragEnd?: () => void;
    }
  ) {
    const isOut = opts.remaining <= 0;

    return (
      <button
        key={coin.id}
        type="button"
        disabled={isOut}
        aria-disabled={isOut}
        draggable={!isOut}
        onDragStart={(e) => {
          if (isOut) {
            e.preventDefault();
            return;
          }
          const sprite = dragSpritesRef.current[`mendiant:${coin.id}`];
          if (sprite && sprite.complete && sprite.naturalWidth > 0) {
            e.dataTransfer.setDragImage(sprite, sprite.clientWidth / 2, sprite.clientHeight / 2);
          } else {
            const img = e.currentTarget.querySelector('img');
            if (img) e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
          }
          opts.onDragStart?.(e);
        }}
        onDragEnd={() => opts.onDragEnd?.()}
        onClick={opts.onClick}
        className={`group relative flex flex-col items-center text-center py-2 px-1 rounded-md transition-opacity ${focusRing} ${
          isOut ? 'opacity-45 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {opts.inBoxCount > 0 && (
          <span className="absolute top-1 right-1 z-10 px-1.5 py-0.5 rounded-full bg-[#F3EFE9] text-[#2F140D] text-[11.5px] font-medium tabular-price leading-none">
            &times;{opts.inBoxCount}
          </span>
        )}

        <div className="h-[82px] sm:h-[90px] w-full flex items-center justify-center">
          <img
            src={MENDIANT_34_IMAGE_BY_ID[coin.id] || '/assets/Mendiant/34/mendiant-dark-orange.png'}
            alt={coin.name}
            draggable={false}
            className="w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-105 select-none"
          />
        </div>

        <span className="mt-2.5 font-display text-[19px] sm:text-[21px] font-normal text-[#2F140D] leading-[1.2]">
          {coin.name}
        </span>

        {coin.nuts && (
          <span className="mt-0.5 text-[11.5px] text-[#5C463E] leading-tight">Contains nuts</span>
        )}

        {isOut && (
          <span className="mt-0.5 text-[11.5px] text-[#8A2B36] font-medium leading-tight">
            Out of stock
          </span>
        )}
      </button>
    );
  }

  const selectedTopperObj = data.toppers.find((t) => t.id === design.topper);
  const topperPreviewText =
    design.topper === 'custom'
      ? design.topperText.trim()
      : design.topper !== 'none'
        ? selectedTopperObj?.text || selectedTopperObj?.label || ''
        : '';

  const summaryRows = Object.entries(currentBoxCounts)
    .map(([id, n]) => ({ flavor: skusById[id], n }))
    .filter((x) => Boolean(x.flavor))
    .sort((a, b) => b.n - a.n || a.flavor.name.localeCompare(b.flavor.name));

  const mendiantSummaryRows = Object.entries(mendiantCounts)
    .map(([id, n]) => ({ coin: skusById[id], n }))
    .filter((x) => Boolean(x.coin))
    .sort((a, b) => b.n - a.n || a.coin.name.localeCompare(b.coin.name));

  const mixSummaryRows = Object.entries(mixCounts)
    .map(([id, n]) => ({ flavor: skusById[id], n }))
    .filter((x) => Boolean(x.flavor))
    .sort((a, b) => b.n - a.n || a.flavor.name.localeCompare(b.flavor.name));

  const mixMendiantSummaryRows = Object.entries(mixMendiantCounts)
    .map(([id, n]) => ({ coin: skusById[id], n }))
    .filter((x) => Boolean(x.coin))
    .sort((a, b) => b.n - a.n || a.coin.name.localeCompare(b.coin.name));

  const isPortraitBox = box.h > box.w;
  const mixShowingMendiants =
    mixSelectedTarget?.kind === 'mendiant' || (!mixSelectedTarget && mixPickerTab === 'mendiant');

  const activeTabLabel =
    PRODUCT_TABS.find((t) => t.id === activeTab)?.label || 'Praline Box';

  const activeStatusMessage =
    activeTab === 'praline'
      ? statusMessage
      : activeTab === 'nama'
        ? namaStatus
        : activeTab === 'mendiants'
          ? mendiantStatus
          : mixStatus;

  const activeFilledLabel =
    activeTab === 'praline'
      ? `${filledCount} of ${totalSlots} filled`
      : activeTab === 'nama'
        ? `${namaFilledCount} of ${namaSplit} ${namaSplit === 1 ? 'section' : 'sections'} filled`
        : activeTab === 'mendiants'
          ? `${mendiantFilledCount} of 10 coins filled`
          : `${mixFilledCount}/16 pralines, ${mixMendiantFilledCount}/8 coins`;

  const activeDisplayPrice =
    activeTab === 'praline'
      ? activePrice
      : activeTab === 'nama'
        ? namaUnitPrice
        : activeTab === 'mendiants'
          ? mendiantPrice
          : mixPrice;

  const activeProgressPct =
    activeTab === 'praline'
      ? progressPct
      : activeTab === 'nama'
        ? namaProgressPct
        : activeTab === 'mendiants'
          ? mendiantProgressPct
          : mixProgressPct;

  const nextOrderDisabled =
    activeTab === 'praline'
      ? remainingCount > 0
      : activeTab === 'nama'
        ? namaRemainingCount > 0 || namaAvail <= 0
        : activeTab === 'mendiants'
          ? !mendiantCanAdd
          : !mixCanAdd;

  const activeAdded =
    activeTab === 'praline'
      ? justAdded
      : activeTab === 'nama'
        ? namaAdded
        : activeTab === 'mendiants'
          ? mendiantAdded
          : mixAdded;

  const activeGiftNote =
    activeTab === 'praline'
      ? design.message
      : activeTab === 'nama'
        ? namaGiftNote
        : activeTab === 'mendiants'
          ? mendiantGiftNote
          : mixGiftNote;

  function handleActiveGiftNoteChange(val: string) {
    if (activeTab === 'praline') setDesign((prev) => ({ ...prev, message: val }));
    else if (activeTab === 'nama') setNamaGiftNote(val);
    else if (activeTab === 'mendiants') setMendiantGiftNote(val);
    else setMixGiftNote(val);
  }

  const hasActiveFilters =
    activeTab === 'praline'
      ? noAlcohol || noNuts || quickFilter !== 'all'
      : activeTab === 'nama'
        ? namaNoAlcohol || namaNoNuts
        : activeTab === 'mendiants'
          ? mendiantNoNuts
          : mixShowingMendiants
            ? mixNoNuts
            : mixNoAlcohol || mixNoNuts || mixQuickFilter !== 'all';

  function clearActiveFilters() {
    setSearchQuery('');
    if (activeTab === 'praline') {
      setNoAlcohol(false);
      setNoNuts(false);
      setQuickFilter('all');
      setSelectedSlot(-1);
      setSwapMode(false);
    } else if (activeTab === 'nama') {
      setNamaNoAlcohol(false);
      setNamaNoNuts(false);
    } else if (activeTab === 'mendiants') {
      setMendiantNoNuts(false);
    } else {
      setMixNoAlcohol(false);
      setMixNoNuts(false);
      setMixQuickFilter('all');
    }
  }

  function handleAutoFillAction() {
    if (activeTab === 'praline') handleAutoFillEmpty();
    else if (activeTab === 'nama') handleNamaReset();
    else if (activeTab === 'mendiants') handleMendiantPreset('assorted');
    else handleMixAutoFillRemaining();
  }

  function handleClearAction() {
    if (activeTab === 'praline') handleClearBox();
    else if (activeTab === 'nama') handleNamaClear();
    else if (activeTab === 'mendiants') handleMendiantClear();
    else handleMixClear();
    setOrderStep('pick');
  }

  function handleNextOrderClick() {
    if (nextOrderDisabled) return;
    setBoxDropdownOpen(false);
    setFilterPopoverOpen(false);
    setOrderStep('note');
  }

  async function handlePlaceOrderClick() {
    let ok = false;
    if (activeTab === 'praline') ok = handleAddPralineBoxToBag();
    else if (activeTab === 'nama') ok = await handleAddNamaToBag();
    else if (activeTab === 'mendiants') ok = await handleAddMendiantToBag();
    else ok = await handleAddMixToBag();
    if (ok) openDrawer();
  }

  return (
    <div className="bg-[#F3F2F0] text-[#2F140D] min-h-[calc(100dvh-65px)] sm:min-h-[calc(100dvh-77px)] lg:h-[calc(100dvh-77px)] lg:overflow-hidden flex flex-col lg:flex-row">
      {/* LEFT STAGE: Box Canvas + Bottom Floating Bar */}
      <div className="flex-1 min-w-0 bg-[#F3F2F0] flex flex-col justify-between px-4 sm:px-8 lg:px-12 py-5 sm:py-7 lg:overflow-hidden">
        {activeStatusMessage && (
          <p role="status" aria-live="polite" className="sr-only">
            {activeStatusMessage}
          </p>
        )}

        {/* Quiet top reorder strip */}
        {activeTab === 'praline' && reorderBanner ? (
          <div className="w-full max-w-[820px] mx-auto mb-3 shrink-0">
            <div
              role="status"
              className="bg-white border-l-4 border-[#6B232D] px-4 py-2.5 text-[14px] text-[#2F140D] rounded-r-sm shadow-xs"
            >
              {reorderBanner}
            </div>
          </div>
        ) : null}

        {/* Centered Interactive Canvas */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-2 w-full">
          {/* ================= TAB 1: PRALINE BOX ================= */}
          {activeTab === 'praline' && (
            <div className="w-full max-w-[800px] mx-auto space-y-3">
              <div data-keep-slot="true" className="w-full space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-[#5C4C44] px-1">
                  <span>
                    {selectedSlot >= 0 && selSlotObj
                      ? `Selected: Space ${selectedSlot + 1} (${shapeDisplayLabel(selSlotObj.shape)})`
                      : 'Click any space below, then click or drag a praline from the bar.'}
                  </span>
                </div>

                <div
                  className={`w-full relative ${
                    isPortraitBox
                      ? 'h-[340px] sm:h-[410px] lg:h-[465px] max-h-[calc(100dvh-250px)]'
                      : 'aspect-[16/10] min-h-[240px] max-h-[min(470px,calc(100dvh-250px))]'
                  }`}
                >
                  <BoxCanvasStage
                    ref={canvasRef}
                    box={box}
                    theme={theme}
                    toppers={data.toppers}
                    flavorsById={skusById}
                    design={design}
                    selectedSlot={selectedSlot}
                    onSelectSlot={handleSelectCanvasSlot}
                    onClearSlot={(i) => clearSlot(i)}
                    onMoveSlot={moveOrSwapSlots}
                    onDropFlavor={(i, fid) => placeFlavor(i, fid, false)}
                  />
                </div>
              </div>

              {selectedSlot >= 0 && selSlotObj && (
                <div
                  data-keep-slot="true"
                  className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] border-b border-border pb-4"
                >
                  <span className="text-foreground font-medium">
                    Space {selectedSlot + 1}: {shapeDisplayLabel(selSlotObj.shape)}
                    {selFlavor ? ` (${selFlavor.name})` : ' (Empty)'}
                  </span>

                  <a
                    href="#chocolate-bar"
                    data-keep-slot="true"
                    className={`lg:hidden text-ribbon underline underline-offset-4 font-medium min-h-[44px] inline-flex items-center ${focusRing}`}
                  >
                    Jump to {shapeDisplayLabel(selSlotObj.shape).toLowerCase()} flavours
                  </a>

                  {selFlavor && (
                    <>
                      <button
                        type="button"
                        data-keep-slot="true"
                        onClick={() => {
                          setSwapMode((s) => !s);
                          announceStatus(
                            !swapMode
                              ? `Click another matching space in the box to swap with Space ${selectedSlot + 1}.`
                              : 'Swap cancelled.'
                          );
                        }}
                        className={`text-foreground underline underline-offset-4 hover:text-ribbon min-h-[44px] inline-flex items-center ${focusRing}`}
                      >
                        {swapMode ? 'Cancel swap' : 'Swap with another space'}
                      </button>
                      <button
                        type="button"
                        data-keep-slot="true"
                        onClick={() => clearSlot(selectedSlot)}
                        className={`text-danger underline underline-offset-4 hover:text-ribbon min-h-[44px] inline-flex items-center ${focusRing}`}
                      >
                        Remove Space {selectedSlot + 1}
                      </button>
                    </>
                  )}

                  {swapMode && (
                    <p className="w-full text-[15px] text-ribbon">
                      Click another compatible space in the box to swap with Space {selectedSlot + 1}.
                    </p>
                  )}
                </div>
              )}

            </div>
          )}

          {/* ================= TAB 2: NAMA CHOCOLATE (5x10 CUBE TRAY) ================= */}
          {activeTab === 'nama' && (
            <div className="w-full max-w-[740px] mx-auto space-y-3">
              <div data-keep-slot="true" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-[#5C4C44] px-1">
                  <span>
                    {namaSelectedSection >= 0
                      ? `Selected: Section ${namaSelectedSection + 1} of ${namaSplit} (${cubesPerSection} cubes)`
                      : 'Click a section below, then click or drag a ganache flavour from the bar.'}
                  </span>
                </div>

                <NamaInteractiveBox
                  namaSplit={namaSplit}
                  namaSections={namaSections}
                  selectedSection={namaSelectedSection}
                  flavourById={NAMA_BY_ID}
                  onSelectSection={setNamaSelectedSection}
                  onDropFlavour={(secIdx, flavourId) => placeNamaFlavour(secIdx, flavourId, false)}
                />
              </div>

              {namaSelectedSection >= 0 && (
                <div
                  data-keep-slot="true"
                  className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] border-b border-border pb-3"
                >
                  <span className="text-foreground font-medium">
                    Section {namaSelectedSection + 1} of {namaSplit} ({cubesPerSection} cubes):{' '}
                    {namaSections[namaSelectedSection]
                      ? NAMA_BY_ID[namaSections[namaSelectedSection]!]?.name || 'Filled'
                      : 'Empty'}
                  </span>
                  <a
                    href="#chocolate-bar"
                    data-keep-slot="true"
                    className={`lg:hidden text-ribbon underline underline-offset-4 font-medium min-h-[44px] inline-flex items-center ${focusRing}`}
                  >
                    Jump to flavours
                  </a>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: MENDIANTS (10-COIN INTERACTIVE TRAY) ================= */}
          {activeTab === 'mendiants' && (
            <div className="w-full max-w-[720px] mx-auto space-y-3">
              <div data-keep-slot="true" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-[#5C4C44] px-1">
                  <span>
                    {mendiantSelectedSlot >= 0
                      ? `Selected: Coin ${mendiantSelectedSlot + 1} of 10`
                      : 'Click any coin space below, then click or drag a coin from the bar.'}
                  </span>
                </div>

                <MendiantsInteractiveBox
                  slots={mendiantSlots}
                  selectedSlot={mendiantSelectedSlot}
                  skusById={skusById}
                  topImageById={MENDIANT_TOP_IMAGE_BY_ID}
                  dragSlot={mendiantDragSlot}
                  setDragSlot={setMendiantDragSlot}
                  onSelectSlot={(idx) =>
                    setMendiantSelectedSlot(mendiantSelectedSlot === idx ? -1 : idx)
                  }
                  onClearSlot={clearMendiantSlot}
                  onSwapSlots={swapMendiantSlots}
                  onPlaceCoin={(idx, coinId) => placeMendiantCoin(idx, coinId, false)}
                />
              </div>

              {mendiantSelectedSlot >= 0 && (
                <div
                  data-keep-slot="true"
                  className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] border-b border-border pb-3"
                >
                  <span className="text-foreground font-medium">
                    Coin {mendiantSelectedSlot + 1} of 10:{' '}
                    {mendiantSlots[mendiantSelectedSlot]
                      ? skusById[mendiantSlots[mendiantSelectedSlot]!]?.name || 'Filled'
                      : 'Empty'}
                  </span>
                  <a
                    href="#chocolate-bar"
                    data-keep-slot="true"
                    className={`lg:hidden text-ribbon underline underline-offset-4 font-medium min-h-[44px] inline-flex items-center ${focusRing}`}
                  >
                    Jump to coins
                  </a>
                  {mendiantSlots[mendiantSelectedSlot] && (
                    <button
                      type="button"
                      data-keep-slot="true"
                      onClick={() => clearMendiantSlot(mendiantSelectedSlot)}
                      className={`text-danger underline underline-offset-4 hover:text-ribbon min-h-[44px] inline-flex items-center ${focusRing}`}
                    >
                      Remove Coin {mendiantSelectedSlot + 1}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 4: MIX HAMPER (16 PRALINES + 8 CUSTOM MENDIANTS) ================= */}
          {activeTab === 'mix' && (
            <div className="w-full max-w-[640px] mx-auto space-y-3">
              <div data-keep-slot="true" className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-[#5C4C44] px-1">
                  <span>
                    Click outer fluted cups for pralines or the center 2 columns for Mendiant coins.
                  </span>
                </div>

                <MixHamperInteractiveBox
                  pralineSlots={mixSlots}
                  mendiantSlots={mixMendiantSlots}
                  selectedTarget={mixSelectedTarget}
                  skusById={skusById}
                  topImageById={MENDIANT_TOP_IMAGE_BY_ID}
                  brokenImages={brokenImages}
                  thumbs={thumbs}
                  dragPralineSlot={mixDragPralineSlot}
                  setDragPralineSlot={setMixDragPralineSlot}
                  dragMendiantSlot={mixDragMendiantSlot}
                  setDragMendiantSlot={setMixDragMendiantSlot}
                  onSelectTarget={selectMixTarget}
                  onClearPralineSlot={clearMixPralineSlot}
                  onClearMendiantSlot={clearMixMendiantSlot}
                  onSwapPralineSlots={swapMixPralineSlots}
                  onSwapMendiantSlots={swapMixMendiantSlots}
                  onPlacePraline={(idx, fid) => placeMixFlavor(idx, fid, false)}
                  onPlaceMendiant={(idx, cid) => placeMixMendiant(idx, cid, false)}
                  onBrokenImage={(skuId) =>
                    setBrokenImages((prev) => ({ ...prev, [skuId]: true }))
                  }
                  onStatus={setMixStatus}
                />
              </div>

              {mixSelectedTarget && (
                <div
                  data-keep-slot="true"
                  className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] border-b border-border pb-3"
                >
                  <span className="text-foreground font-medium">
                    {mixSelectedTarget.kind === 'praline'
                      ? `Space P${mixSelectedTarget.index + 1}: ${
                          mixSlots[mixSelectedTarget.index]
                            ? skusById[mixSlots[mixSelectedTarget.index]!]?.name || 'Filled'
                            : 'Empty'
                        }`
                      : `Coin M${mixSelectedTarget.index + 1}: ${
                          mixMendiantSlots[mixSelectedTarget.index]
                            ? skusById[mixMendiantSlots[mixSelectedTarget.index]!]?.name ||
                              'Filled'
                            : 'Empty'
                        }`}
                  </span>
                  <a
                    href="#chocolate-bar"
                    data-keep-slot="true"
                    className={`lg:hidden text-ribbon underline underline-offset-4 font-medium min-h-[44px] inline-flex items-center ${focusRing}`}
                  >
                    Jump to {mixSelectedTarget.kind === 'mendiant' ? 'coins' : 'pralines'}
                  </a>
                  {((mixSelectedTarget.kind === 'praline' &&
                    mixSlots[mixSelectedTarget.index]) ||
                    (mixSelectedTarget.kind === 'mendiant' &&
                      mixMendiantSlots[mixSelectedTarget.index])) && (
                    <button
                      type="button"
                      data-keep-slot="true"
                      onClick={() => {
                        if (mixSelectedTarget.kind === 'praline') {
                          clearMixPralineSlot(mixSelectedTarget.index);
                        } else {
                          clearMixMendiantSlot(mixSelectedTarget.index);
                        }
                      }}
                      className={`text-danger underline underline-offset-4 hover:text-ribbon min-h-[44px] inline-flex items-center ${focusRing}`}
                    >
                      Remove selected
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Floating Action Bar (Box Dropdown, Auto Fill, Clear Box, Preview Box) */}
        <div className="relative z-10 w-full max-w-[820px] mx-auto pt-5 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            {/* 1. Box Selector Dropdown */}
            <div ref={boxDropdownRef} data-keep-slot="true" className="relative">
              <button
                type="button"
                aria-expanded={boxDropdownOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setBoxDropdownOpen((o) => !o);
                  setFilterPopoverOpen(false);
                }}
                className={`h-11 px-4 sm:px-5 rounded-[4px] bg-white text-[#2F140D] shadow-[0_4px_14px_rgba(47,20,13,0.08)] hover:bg-[#FAF8F4] inline-flex items-center gap-2.5 text-[14.5px] font-normal transition-colors cursor-pointer ${focusRing}`}
              >
                <span>{activeTabLabel}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    boxDropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {boxDropdownOpen && (
                <div
                  role="dialog"
                  aria-label="Choose box type, size, and style"
                  className="absolute bottom-full left-0 mb-2.5 z-40 w-[300px] sm:w-[350px] max-h-[68vh] overflow-y-auto bg-white rounded-md shadow-[0_14px_38px_rgba(47,20,13,0.16)] border border-[#E6DED3] p-4 space-y-4 text-left"
                >
                  {/* Box Type */}
                  <div className="space-y-1.5">
                    <div className="text-[12.5px] font-semibold text-[#5C4C44]">Box Type</div>
                    <div className="grid grid-cols-1 gap-1">
                      {PRODUCT_TABS.map((tab) => {
                        const active = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => handleSelectProductTab(tab.id)}
                            className={`w-full min-h-[40px] px-2.5 rounded-sm flex items-center justify-between text-[14.5px] transition-colors cursor-pointer ${focusRing} ${
                              active
                                ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                                : 'text-[#5C4C44] hover:bg-[#FAF8F4] hover:text-[#2F140D]'
                            }`}
                          >
                            <span>{tab.label}</span>
                            {active && (
                              <Check className="w-4 h-4 text-[#A67C3B]" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Praline Box Size & Style */}
                  {activeTab === 'praline' && (
                    <>
                      <div className="border-t border-[#E6DED3] pt-3 space-y-1.5">
                        <div className="text-[12.5px] font-semibold text-[#5C4C44]">Box Size</div>
                        <div className="grid grid-cols-1 gap-1">
                          {data.boxes.map((b) => {
                            const pkgStock = skusById[b.packagingSkuId]?.available ?? 0;
                            const out = pkgStock <= 0;
                            const active = b.id === box.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                disabled={out}
                                onClick={() => {
                                  handleChangeBox(b.id);
                                  setBoxDropdownOpen(false);
                                }}
                                className={`w-full min-h-[40px] px-2.5 rounded-sm flex items-center justify-between text-[14px] transition-colors ${focusRing} ${
                                  active
                                    ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                                    : out
                                      ? 'text-[#5C4C44]/50 cursor-not-allowed line-through'
                                      : 'text-[#5C4C44] hover:bg-[#FAF8F4] hover:text-[#2F140D] cursor-pointer'
                                }`}
                              >
                                <span>{b.short}</span>
                                <span className="tabular-price text-[13.5px]">
                                  {formatRp(b.price)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="border-t border-[#E6DED3] pt-3 space-y-1.5">
                        <div className="text-[12.5px] font-semibold text-[#5C4C44]">
                          Box Style
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {data.themes.map((t) => {
                            const active = design.theme === t.id;
                            const isWhiteFinish = t.frameFinish === 'white';
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleChangeTheme(t.id)}
                                className={`min-h-[42px] px-2 py-1.5 rounded-sm flex items-center gap-2 text-[13px] transition-colors cursor-pointer ${focusRing} ${
                                  active
                                    ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                                    : 'text-[#5C4C44] hover:bg-[#FAF8F4] hover:text-[#2F140D]'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-[2px] p-[2px] shrink-0 ${
                                    isWhiteFinish
                                      ? 'bg-white ring-1 ring-[#D7CEC4]'
                                      : 'bg-[#3A2116]'
                                  }`}
                                  aria-hidden="true"
                                >
                                  <img
                                    src={t.insert}
                                    alt=""
                                    className="w-full h-full object-cover rounded-[1px]"
                                    draggable={false}
                                  />
                                </span>
                                <span className="truncate">{t.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Nama Split Options */}
                  {activeTab === 'nama' && (
                    <div className="border-t border-[#E6DED3] pt-3 space-y-1.5">
                      <div className="text-[12.5px] font-semibold text-[#5C4C44]">
                        Tray Split (50 Cubes, 5 x 10)
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {(
                          [
                            [1, '1 Flavour (50 cubes)', 230000],
                            [2, '2 Flavours (25 + 25 cubes)', 230000],
                            [5, '5 Flavours (5 x 10 cubes)', 250000],
                          ] as const
                        ).map(([splitVal, label, priceVal]) => {
                          const active = namaSplit === splitVal;
                          return (
                            <button
                              key={splitVal}
                              type="button"
                              onClick={() => {
                                handleChangeNamaSplit(splitVal);
                                setBoxDropdownOpen(false);
                              }}
                              className={`w-full min-h-[40px] px-2.5 rounded-sm flex items-center justify-between text-[13.5px] transition-colors cursor-pointer ${focusRing} ${
                                active
                                  ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                                  : 'text-[#5C4C44] hover:bg-[#FAF8F4] hover:text-[#2F140D]'
                              }`}
                            >
                              <span>{label}</span>
                              <span className="tabular-price">{formatRp(priceVal)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Mendiant Presets */}
                  {activeTab === 'mendiants' && (
                    <div className="border-t border-[#E6DED3] pt-3 space-y-1.5">
                      <div className="text-[12.5px] font-semibold text-[#5C4C44]">
                        Quick Presets
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {(
                          [
                            ['assorted', 'Assorted 5 Colours'],
                            ['dark_milk', 'Dark & Milk'],
                            ['all_dark', 'All Dark'],
                          ] as const
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              handleMendiantPreset(mode);
                              setBoxDropdownOpen(false);
                            }}
                            className={`w-full min-h-[38px] px-2.5 rounded-sm text-left text-[14px] text-[#5C4C44] hover:bg-[#FAF8F4] hover:text-[#2F140D] transition-colors cursor-pointer ${focusRing}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mix Hamper Picker Switch */}
                  {activeTab === 'mix' && (
                    <div className="border-t border-[#E6DED3] pt-3 space-y-1.5">
                      <div className="text-[12.5px] font-semibold text-[#5C4C44]">Picker View</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMixSelectedTarget(null);
                            setMixPickerTab('praline');
                            setBoxDropdownOpen(false);
                          }}
                          className={`min-h-[38px] px-2.5 rounded-sm text-[13.5px] transition-colors cursor-pointer ${focusRing} ${
                            !mixShowingMendiants
                              ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                              : 'text-[#5C4C44] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          Pralines (16)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMixSelectedTarget(null);
                            setMixPickerTab('mendiant');
                            setBoxDropdownOpen(false);
                          }}
                          className={`min-h-[38px] px-2.5 rounded-sm text-[13.5px] transition-colors cursor-pointer ${focusRing} ${
                            mixShowingMendiants
                              ? 'bg-[#F3EFE9] text-[#2F140D] font-semibold'
                              : 'text-[#5C4C44] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          Coins (8)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Auto Fill */}
            <button
              type="button"
              onClick={handleAutoFillAction}
              className={`h-11 px-4 sm:px-5 rounded-[4px] bg-white text-[#2F140D] shadow-[0_4px_14px_rgba(47,20,13,0.08)] hover:bg-[#FAF8F4] inline-flex items-center text-[14.5px] font-normal transition-colors cursor-pointer ${focusRing}`}
            >
              Auto Fill
            </button>

            {/* 3. Clear Box */}
            <button
              type="button"
              onClick={handleClearAction}
              className={`h-11 px-4 sm:px-5 rounded-[4px] bg-white text-[#2F140D] shadow-[0_4px_14px_rgba(47,20,13,0.08)] hover:bg-[#FAF8F4] inline-flex items-center text-[14.5px] font-normal transition-colors cursor-pointer ${focusRing}`}
            >
              Clear Box
            </button>

            {/* 4. Preview Box (Unified across all box types) */}
            <button
              ref={previewTriggerRef}
              type="button"
              onClick={() => void openPreviewModal('inside')}
              className={`h-11 px-4 sm:px-5 rounded-[4px] bg-white text-[#2F140D] shadow-[0_4px_14px_rgba(47,20,13,0.08)] hover:bg-[#FAF8F4] inline-flex items-center text-[14.5px] font-normal transition-colors cursor-pointer ${focusRing}`}
            >
              Preview Box
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Step 1 (Pick Your Chocolate) / Step 2 (Gift Note & Topper -> Place Order) */}
      <aside
        id="chocolate-bar"
        data-keep-slot="true"
        aria-label={orderStep === 'pick' ? 'Pick Your Chocolate' : 'Gift Note and Topper'}
        className="w-full lg:w-[400px] xl:w-[440px] shrink-0 bg-white flex flex-col lg:h-full lg:overflow-hidden border-t lg:border-t-0 lg:border-l border-[#E6DED3]/70"
      >
        {orderStep === 'pick' ? (
          <>
            {/* Top Header, Search & Filter Popover */}
        <div className="px-6 sm:px-8 pt-6 sm:pt-7 pb-4 shrink-0 space-y-3">
          <h1 className="font-display text-[32px] sm:text-[36px] font-normal text-[#2F140D] leading-[1.15]">
            Pick Your Chocolate
          </h1>

          {/* Search Input + Filter Icon Button */}
          <div ref={filterPopoverRef} data-keep-slot="true" className="relative pt-1">
            <div className="flex items-end gap-3">
              <div className="flex-1 relative border-b border-[#2F140D]/55 focus-within:border-[#2F140D] transition-colors">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Product"
                  aria-label="Search Product"
                  className="w-full py-2 pr-7 bg-transparent text-[14px] text-[#2F140D] placeholder:text-[#9A8A82] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className={`absolute right-0 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#5C4C44] hover:text-[#2F140D] cursor-pointer ${focusRing}`}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                aria-label="Filter chocolates"
                aria-expanded={filterPopoverOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setFilterPopoverOpen((o) => !o);
                  setBoxDropdownOpen(false);
                }}
                className={`relative w-10 h-10 shrink-0 rounded-[2px] bg-[#2F140D] text-white hover:bg-[#431E14] flex items-center justify-center transition-colors cursor-pointer ${focusRing}`}
              >
                <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
                {hasActiveFilters && (
                  <span
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#A67C3B] ring-2 ring-white"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>

            {/* Filter Popover */}
            {filterPopoverOpen && (
              <div
                role="dialog"
                aria-label="Chocolate filters"
                className="absolute right-0 top-full mt-2.5 z-40 w-[290px] sm:w-[320px] bg-white rounded-md shadow-[0_14px_38px_rgba(47,20,13,0.16)] border border-[#E6DED3] p-4 space-y-4"
              >
                {/* Dietary Checkboxes */}
                <div className="space-y-1">
                  <div className="text-[12.5px] font-semibold text-[#5C4C44]">Dietary</div>
                  <div className="flex flex-wrap items-center gap-x-5">
                    {activeTab === 'praline' && (
                      <>
                        {renderCheckbox('No Alcohol', noAlcohol, setNoAlcohol)}
                        {renderCheckbox('No Nuts', noNuts, setNoNuts)}
                      </>
                    )}
                    {activeTab === 'nama' && (
                      <>
                        {renderCheckbox('No Alcohol', namaNoAlcohol, setNamaNoAlcohol)}
                        {renderCheckbox('No Nuts', namaNoNuts, setNamaNoNuts)}
                      </>
                    )}
                    {activeTab === 'mendiants' &&
                      renderCheckbox('No Nuts', mendiantNoNuts, setMendiantNoNuts)}
                    {activeTab === 'mix' && (
                      <>
                        {!mixShowingMendiants &&
                          renderCheckbox('No Alcohol', mixNoAlcohol, setMixNoAlcohol)}
                        {renderCheckbox('No Nuts', mixNoNuts, setMixNoNuts)}
                      </>
                    )}
                  </div>
                </div>

                {/* Category Filters (Praline & Mix Pralines) */}
                {(activeTab === 'praline' || (activeTab === 'mix' && !mixShowingMendiants)) && (
                  <div className="border-t border-[#E6DED3] pt-3 space-y-2">
                    <div className="text-[12.5px] font-semibold text-[#5C4C44]">Collection</div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {(
                        [
                          ['all', 'All'],
                          ['best', 'Best Sellers'],
                          ['hand_painted', 'Hand-Painted'],
                          ['classic', 'Classic'],
                        ] as const
                      ).map(([id, label]) => {
                        const active =
                          activeTab === 'praline'
                            ? !selSlotObj && quickFilter === id
                            : mixQuickFilter === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              if (activeTab === 'praline') {
                                setSelectedSlot(-1);
                                setSwapMode(false);
                                setQuickFilter(id);
                              } else {
                                setMixQuickFilter(id);
                              }
                            }}
                            className={`min-h-[36px] border-b-2 text-[14px] transition-colors cursor-pointer ${focusRing} ${
                              active
                                ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                                : 'border-transparent text-[#5C4C44] hover:text-[#2F140D]'
                            }`}
                          >
                            {id === 'best' && <Star className="inline h-3.5 w-3.5 fill-current -mt-px mr-1" aria-hidden="true" />}
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Shape Filters (Praline) */}
                {activeTab === 'praline' && availableShapesInBox.length > 0 && (
                  <div className="border-t border-[#E6DED3] pt-3 space-y-2">
                    <div className="text-[12.5px] font-semibold text-[#5C4C44]">Shape</div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {availableShapesInBox.map((sh) => {
                        const active = !selSlotObj && quickFilter === sh;
                        return (
                          <button
                            key={sh}
                            type="button"
                            onClick={() => {
                              setSelectedSlot(-1);
                              setSwapMode(false);
                              setQuickFilter(sh);
                            }}
                            className={`min-h-[36px] border-b-2 text-[14px] transition-colors cursor-pointer ${focusRing} ${
                              active
                                ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                                : 'border-transparent text-[#5C4C44] hover:text-[#2F140D]'
                            }`}
                          >
                            {shapeDisplayLabel(sh)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="border-t border-[#E6DED3] pt-2.5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={clearActiveFilters}
                    className={`text-[13.5px] text-[#6B232D] underline underline-offset-4 hover:text-[#2F140D] cursor-pointer ${focusRing}`}
                  >
                    Clear filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterPopoverOpen(false)}
                    className={`text-[13.5px] font-medium text-[#2F140D] hover:text-[#A67C3B] cursor-pointer ${focusRing}`}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Active Slot / Section Contextual Strip */}
          {activeTab === 'praline' && selSlotObj && (
            <div className="bg-[#F3EFE9] border-l-4 border-[#A67C3B] px-3.5 py-2 space-y-0.5">
              <div className="text-[13.5px] font-semibold text-[#2F140D]">
                Showing {shapeDisplayLabel(selSlotObj.shape)} flavours for Space {selectedSlot + 1}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSlot(-1);
                  setSwapMode(false);
                }}
                className={`text-[13px] font-medium text-[#2F140D] underline underline-offset-4 hover:text-[#6B232D] cursor-pointer ${focusRing}`}
              >
                Show all flavours
              </button>
            </div>
          )}

          {activeTab === 'nama' && namaSelectedSection >= 0 && (
            <div className="bg-[#F3EFE9] border-l-4 border-[#A67C3B] px-3.5 py-2 space-y-0.5">
              <div className="text-[13.5px] font-semibold text-[#2F140D]">
                Picking for Section {namaSelectedSection + 1} of {namaSplit} ({cubesPerSection} cubes)
              </div>
              <button
                type="button"
                onClick={() => setNamaSelectedSection(-1)}
                className={`text-[13px] font-medium text-[#2F140D] underline underline-offset-4 hover:text-[#6B232D] cursor-pointer ${focusRing}`}
              >
                Clear selection
              </button>
            </div>
          )}

          {activeTab === 'mendiants' && mendiantSelectedSlot >= 0 && (
            <div className="bg-[#F3EFE9] border-l-4 border-[#A67C3B] px-3.5 py-2 space-y-0.5">
              <div className="text-[13.5px] font-semibold text-[#2F140D]">
                Picking for Coin {mendiantSelectedSlot + 1}
              </div>
              <button
                type="button"
                onClick={() => setMendiantSelectedSlot(-1)}
                className={`text-[13px] font-medium text-[#2F140D] underline underline-offset-4 hover:text-[#6B232D] cursor-pointer ${focusRing}`}
              >
                Clear selection
              </button>
            </div>
          )}

          {activeTab === 'mix' && (
            <div className="flex items-center gap-5 border-b border-[#E6DED3] pt-1">
              <button
                type="button"
                onClick={() => {
                  setMixSelectedTarget(null);
                  setMixPickerTab('praline');
                }}
                className={`pb-2 border-b-2 -mb-px text-[14px] transition-colors cursor-pointer ${focusRing} ${
                  !mixShowingMendiants
                    ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                    : 'border-transparent text-[#5C4C44]'
                }`}
              >
                Pralines ({allPralines.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMixSelectedTarget(null);
                  setMixPickerTab('mendiant');
                }}
                className={`pb-2 border-b-2 -mb-px text-[14px] transition-colors cursor-pointer ${focusRing} ${
                  mixShowingMendiants
                    ? 'border-[#A67C3B] text-[#2F140D] font-semibold'
                    : 'border-transparent text-[#5C4C44]'
                }`}
              >
                Mendiant Coins ({mendiantCoins.length})
              </button>
            </div>
          )}
        </div>

        {/* Scrollable 2-Column Picker Grid */}
        <div data-lenis-prevent className="overflow-y-auto flex-1 min-h-0 px-6 sm:px-8 py-4">
          {activeTab === 'praline' &&
            (filteredFlavors.length === 0 ? (
              <div className="py-10 text-center text-[14.5px] text-[#5C4C44] space-y-3">
                <p>No chocolates match your search or filters.</p>
                <button
                  type="button"
                  onClick={clearActiveFilters}
                  className={`text-[14.5px] font-medium text-[#2F140D] underline underline-offset-4 cursor-pointer ${focusRing}`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-6 content-start">
                {filteredFlavors.map((f) =>
                  renderChocolateTile(f, {
                    inBoxCount: currentBoxCounts[f.id] || 0,
                    remaining: remainingStockFor(f.id),
                    onClick: () => handleFlavorClick(f),
                    onDragStart: (e) => {
                      (window as unknown as { __dragFlavor?: string }).__dragFlavor = f.id;
                      e.dataTransfer.setData('text/plain', f.id);
                      e.dataTransfer.effectAllowed = 'copy';
                      canvasRef.current?.showHint(f.id);
                    },
                    onDragEnd: () => {
                      delete (window as unknown as { __dragFlavor?: string }).__dragFlavor;
                      canvasRef.current?.showHint(null);
                    },
                  })
                )}
              </div>
            ))}

          {activeTab === 'nama' &&
            (filteredNamaFlavours.length === 0 ? (
              <div className="py-10 text-center text-[14.5px] text-[#5C4C44] space-y-3">
                <p>No ganache flavours match your search or filters.</p>
                <button
                  type="button"
                  onClick={clearActiveFilters}
                  className={`text-[14.5px] font-medium text-[#2F140D] underline underline-offset-4 cursor-pointer ${focusRing}`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-6 content-start">
                {filteredNamaFlavours.map((f) => renderNamaFlavourTile(f))}
              </div>
            ))}

          {activeTab === 'mendiants' &&
            (filteredMendiantCoins.length === 0 ? (
              <div className="py-10 text-center text-[14.5px] text-[#5C4C44] space-y-3">
                <p>No Mendiant coins match your search or filters.</p>
                <button
                  type="button"
                  onClick={clearActiveFilters}
                  className={`text-[14.5px] font-medium text-[#2F140D] underline underline-offset-4 cursor-pointer ${focusRing}`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-6 content-start">
                {filteredMendiantCoins.map((coin) =>
                  renderMendiantCoinTile(coin, {
                    inBoxCount: mendiantCounts[coin.id] || 0,
                    remaining: remainingStockForMendiant(coin.id),
                    onClick: () => handleMendiantCoinClick(coin),
                    onDragStart: (e) => {
                      (window as unknown as { __dragMendiant?: string }).__dragMendiant = coin.id;
                      e.dataTransfer.setData('text/x-mendiant-coin', coin.id);
                      e.dataTransfer.setData('text/plain', coin.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    },
                    onDragEnd: () => {
                      delete (window as unknown as { __dragMendiant?: string }).__dragMendiant;
                    },
                  })
                )}
              </div>
            ))}

          {activeTab === 'mix' &&
            (!mixShowingMendiants ? (
              filteredMixFlavors.length === 0 ? (
                <div className="py-10 text-center text-[14.5px] text-[#5C4C44] space-y-3">
                  <p>No pralines match your search or filters.</p>
                  <button
                    type="button"
                    onClick={clearActiveFilters}
                    className={`text-[14.5px] font-medium text-[#2F140D] underline underline-offset-4 cursor-pointer ${focusRing}`}
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-x-6 gap-y-6 content-start">
                  {filteredMixFlavors.map((f) =>
                    renderChocolateTile(f, {
                      inBoxCount: mixCounts[f.id] || 0,
                      remaining: remainingStockForMixPraline(f.id),
                      onClick: () => handleMixFlavorClick(f),
                      onDragStart: (e) => {
                        (window as unknown as { __dragFlavor?: string }).__dragFlavor = f.id;
                        e.dataTransfer.setData('text/plain', f.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      },
                      onDragEnd: () => {
                        delete (window as unknown as { __dragFlavor?: string }).__dragFlavor;
                      },
                    })
                  )}
                </div>
              )
            ) : filteredMixMendiantCoins.length === 0 ? (
              <div className="py-10 text-center text-[14.5px] text-[#5C4C44] space-y-3">
                <p>No Mendiant coins match your search or filters.</p>
                <button
                  type="button"
                  onClick={clearActiveFilters}
                  className={`text-[14.5px] font-medium text-[#2F140D] underline underline-offset-4 cursor-pointer ${focusRing}`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-6 content-start">
                {filteredMixMendiantCoins.map((coin) =>
                  renderMendiantCoinTile(coin, {
                    inBoxCount: mixMendiantCounts[coin.id] || 0,
                    remaining: remainingStockForMixMendiant(coin.id),
                    onClick: () => handleMixMendiantClick(coin),
                    onDragStart: (e) => {
                      (window as unknown as { __dragMendiant?: string }).__dragMendiant = coin.id;
                      e.dataTransfer.setData('text/x-mendiant-coin', coin.id);
                      e.dataTransfer.setData('text/plain', coin.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    },
                    onDragEnd: () => {
                      delete (window as unknown as { __dragMendiant?: string }).__dragMendiant;
                    },
                  })
                )}
              </div>
            ))}
        </div>

          </>
        ) : (
          <>
            {/* Step 2 Header: Back to Chocolates + Gift Note & Topper */}
            <div className="px-6 sm:px-8 pt-6 sm:pt-7 pb-4 shrink-0 border-b border-[#E6DED3]/70 space-y-2.5">
              <button
                type="button"
                onClick={() => setOrderStep('pick')}
                className={`inline-flex items-center gap-1.5 text-[13.5px] text-[#5C4C44] hover:text-[#2F140D] transition-colors cursor-pointer ${focusRing}`}
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to Chocolates</span>
              </button>

              <div>
                <h1 className="font-display text-[32px] sm:text-[36px] font-normal text-[#2F140D] leading-[1.15]">
                  {activeTab === 'praline' && box.topper ? 'Gift Note & Topper' : 'Gift Note'}
                </h1>
                <p className="mt-1 text-[13.5px] text-[#5C4C44] leading-[1.5]">
                  {activeTab === 'praline' && box.topper
                    ? 'Optional. Add a topper or personal message before placing your order.'
                    : 'Optional. Add a personal message before placing your order.'}
                </p>
              </div>
            </div>

            {/* Step 2 Scrollable Form & Summary */}
            <div className="overflow-y-auto flex-1 min-h-0 px-6 sm:px-8 py-5 space-y-5">
              {activeTab === 'praline' && box.topper && (
                <div className="space-y-2">
                  <label
                    htmlFor="box-topper-select"
                    className="block text-[14px] font-medium text-[#2F140D]"
                  >
                    Topper (Optional)
                  </label>
                  <select
                    id="box-topper-select"
                    value={design.topper}
                    onChange={(e) => {
                      setTopperManuallySet(true);
                      setDesign((prev) => ({ ...prev, topper: e.target.value }));
                    }}
                    className={`w-full min-h-[46px] px-3.5 rounded-sm bg-white border border-[#E6DED3] text-[15px] text-[#2F140D] ${focusRing}`}
                  >
                    {data.toppers.map((tp) => {
                      const out =
                        tp.id !== 'none' &&
                        tp.skuId &&
                        (skusById[tp.skuId]?.available ?? 0) -
                          (cartSkuUsage[tp.skuId] || 0) <=
                          0;
                      return (
                        <option key={tp.id} value={tp.id} disabled={Boolean(out)}>
                          {tp.label}
                          {out ? ' (Out of stock)' : ''}
                        </option>
                      );
                    })}
                  </select>

                  {design.topper === 'custom' && (
                    <div className="pt-1.5 space-y-1">
                      <label
                        htmlFor="custom-topper-text"
                        className="block text-[14px] font-medium text-[#2F140D]"
                      >
                        Custom Topper Message
                      </label>
                      <input
                        id="custom-topper-text"
                        type="text"
                        maxLength={22}
                        value={design.topperText}
                        onChange={(e) =>
                          setDesign((prev) => ({ ...prev, topperText: e.target.value }))
                        }
                        placeholder="Happy Anniversary"
                        className={`w-full min-h-[46px] px-3.5 rounded-sm bg-white border border-[#E6DED3] text-[15px] text-[#2F140D] placeholder:text-[#5C4C44]/60 ${focusRing}`}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-4">
                  <label
                    htmlFor="studio-gift-card-message"
                    className="block text-[14px] font-medium text-[#2F140D]"
                  >
                    Gift Card Message (Optional)
                  </label>
                  <span className="tabular-price text-[12.5px] text-[#5C4C44]">
                    {activeGiftNote.length}/250
                  </span>
                </div>
                <textarea
                  id="studio-gift-card-message"
                  rows={4}
                  maxLength={250}
                  value={activeGiftNote}
                  onChange={(e) => handleActiveGiftNoteChange(e.target.value)}
                  placeholder="Write a warm note for your gift card..."
                  className={`w-full px-3.5 py-3 rounded-sm bg-white border border-[#E6DED3] text-[15px] text-[#2F140D] placeholder:text-[#5C4C44]/60 leading-[1.55] ${focusRing}`}
                />
              </div>

              {(activeGiftNote.trim() || (activeTab === 'praline' && topperPreviewText)) && (
                <div
                  className="bg-[#FAF8F4] rounded-sm px-4 py-3.5 text-center space-y-1"
                  aria-label="Gift card message preview"
                >
                  {activeTab === 'praline' && topperPreviewText && (
                    <p className="text-[12.5px] font-semibold text-[#6B232D]">
                      Topper: {topperPreviewText}
                    </p>
                  )}
                  <p className="font-display text-[21px] text-[#2F140D] leading-[1.3] break-words">
                    &ldquo;{activeGiftNote.trim() || 'Made fresh in Denpasar, gifted with warmth.'}
                    &rdquo;
                  </p>
                  <p className="text-[12px] text-[#5C4C44]">Louis-Aline Chocolatier, Bali</p>
                </div>
              )}

              {/* Inside Your Box Breakdown */}
              {activeTab === 'praline' && summaryRows.length > 0 && (
                <div className="pt-3 border-t border-[#E6DED3] space-y-1.5">
                  <div className="text-[13px] font-semibold text-[#5C4C44]">Inside Your Box</div>
                  <ul className="divide-y divide-[#E6DED3]">
                    {summaryRows.map(({ flavor, n }) => (
                      <li
                        key={flavor.id}
                        className="py-1.5 flex items-center justify-between gap-3 text-[14px] text-[#2F140D]"
                      >
                        <span>{flavor.name}</span>
                        <span className="tabular-price text-[#5C4C44]">{n} pcs</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeTab === 'nama' && (
                <div className="pt-3 border-t border-[#E6DED3] space-y-1.5">
                  <div className="text-[13px] font-semibold text-[#5C4C44]">
                    Inside Your Tray (50 Cubes, 5 x 10)
                  </div>
                  <ul className="divide-y divide-[#E6DED3]">
                    {namaSections.map((id, idx) => {
                      const fl = id ? NAMA_BY_ID[id] : null;
                      return (
                        <li
                          key={idx}
                          className="py-1.5 flex items-center justify-between gap-3 text-[14px] text-[#2F140D]"
                        >
                          <span>{fl ? fl.name : `Section ${idx + 1} (Empty)`}</span>
                          <span className="tabular-price text-[#5C4C44]">
                            {cubesPerSection} cubes
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {activeTab === 'mendiants' && mendiantSummaryRows.length > 0 && (
                <div className="pt-3 border-t border-[#E6DED3] space-y-1.5">
                  <div className="text-[13px] font-semibold text-[#5C4C44]">Inside Your Box</div>
                  <ul className="divide-y divide-[#E6DED3]">
                    {mendiantSummaryRows.map(({ coin, n }) => (
                      <li
                        key={coin.id}
                        className="py-1.5 flex items-center justify-between gap-3 text-[14px] text-[#2F140D]"
                      >
                        <span>{coin.name}</span>
                        <span className="tabular-price text-[#5C4C44]">{n} pcs</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeTab === 'mix' &&
                (mixSummaryRows.length > 0 || mixMendiantSummaryRows.length > 0) && (
                  <div className="pt-3 border-t border-[#E6DED3] space-y-3">
                    {mixSummaryRows.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[13px] font-semibold text-[#5C4C44]">
                          Selected Pralines ({mixFilledCount}/16)
                        </div>
                        <ul className="divide-y divide-[#E6DED3]">
                          {mixSummaryRows.map(({ flavor, n }) => (
                            <li
                              key={flavor.id}
                              className="py-1.5 flex items-center justify-between gap-3 text-[14px] text-[#2F140D]"
                            >
                              <span>{flavor.name}</span>
                              <span className="tabular-price text-[#5C4C44]">{n} pcs</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {mixMendiantSummaryRows.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[13px] font-semibold text-[#5C4C44]">
                          Selected Mendiant Coins ({mixMendiantFilledCount}/8)
                        </div>
                        <ul className="divide-y divide-[#E6DED3]">
                          {mixMendiantSummaryRows.map(({ coin, n }) => (
                            <li
                              key={coin.id}
                              className="py-1.5 flex items-center justify-between gap-3 text-[14px] text-[#2F140D]"
                            >
                              <span>{coin.name}</span>
                              <span className="tabular-price text-[#5C4C44]">{n} pcs</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
            </div>
          </>
        )}

        {/* Bottom Sticky Summary & Next Order / Place Order CTA */}
        <div className="shrink-0 px-6 sm:px-8 pt-3 pb-6 bg-white border-t border-[#E6DED3]/70 space-y-2.5">
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="tabular-price text-[#5C4C44]">{activeFilledLabel}</span>
            <span className="tabular-price font-semibold text-[#2F140D] text-[15px]">
              {formatRp(activeDisplayPrice)}
            </span>
          </div>

          <div
            className="w-full h-[2px] bg-[#E6DED3] overflow-hidden"
            role="progressbar"
            aria-valuenow={activeProgressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Box completion"
          >
            <div
              className="h-full bg-[#A67C3B] transition-all duration-300"
              style={{ width: `${activeProgressPct}%` }}
            />
          </div>

          <button
            type="button"
            disabled={nextOrderDisabled}
            aria-disabled={nextOrderDisabled}
            onClick={orderStep === 'pick' ? handleNextOrderClick : handlePlaceOrderClick}
            className={`w-full h-[50px] font-display text-[20px] font-normal tracking-[0.01em] transition-colors ${focusRing} ${
              nextOrderDisabled
                ? 'bg-[#2F140D]/35 text-white/75 cursor-not-allowed'
                : 'bg-[#2F140D] text-white hover:bg-[#431E14] cursor-pointer'
            }`}
          >
            {orderStep === 'pick' ? 'Next Order' : 'Place Order'}
          </button>

          {activeAdded && (
            <div className="flex items-center justify-between gap-3 text-[13.5px] pt-0.5">
              <span className="inline-flex items-center gap-1.5 text-[#3F6F4E] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#3F6F4E]" aria-hidden="true" />
                Added to bag
              </span>
              <Link
                to="/checkout"
                className={`font-semibold text-[#6B232D] underline underline-offset-4 hover:text-[#2F140D] ${focusRing}`}
              >
                Proceed to Checkout
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Off-viewport transparent chocolate drag-ghost sprites for Praline, Nama & Mendiant tiles */}
      <div
        aria-hidden="true"
        className="fixed -top-[400px] -left-[400px] pointer-events-none select-none flex gap-2"
      >
        {allPralines.map((f) => (
          <img
            key={`ghost-praline-${f.id}`}
            ref={(el) => {
              dragSpritesRef.current[`praline:${f.id}`] = el;
            }}
            src={`/assets/Praline/top/${f.id}.png`}
            alt=""
            className="w-[78px] h-[78px] object-contain"
          />
        ))}
        {NAMA_FLAVOURS.map((fl) => (
          <img
            key={`ghost-nama-${fl.id}`}
            ref={(el) => {
              dragSpritesRef.current[`nama:${fl.id}`] = el;
            }}
            src={`/assets/Nama/top/${fl.id}.png`}
            alt=""
            className="w-[74px] h-[74px] object-contain"
          />
        ))}
        {mendiantCoins.map((coin) => (
          <img
            key={`ghost-mendiant-${coin.id}`}
            ref={(el) => {
              dragSpritesRef.current[`mendiant:${coin.id}`] = el;
            }}
            src={
              MENDIANT_TOP_IMAGE_BY_ID[coin.id] || '/assets/Mendiant/34-cut/mendiant-dark-orange.png'
            }
            alt=""
            className="w-[78px] h-[78px] object-contain"
          />
        ))}
      </div>

      {/* Accessible Preview Box Modal (Unified across all box types) */}
      {previewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-keep-slot="true"
            className="fixed inset-0 z-[60] bg-[#2C1D18]/65 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewOpen(false);
            }}
          >
            <div
              ref={previewDialogRef}
              data-keep-slot="true"
              className="bg-[#FAF8F4] text-[#2C1D18] rounded-md max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-[#E6DED3] flex items-center justify-between gap-4">
                <div>
                  <h2
                    id="preview-modal-title"
                    className="font-display text-[28px] font-medium text-[#2C1D18] leading-tight"
                  >
                    Preview Box
                  </h2>
                  <p className="text-[15px] text-[#5C4C44]">
                    {activeTab === 'praline'
                      ? `${box.name}, ${theme.name}`
                      : activeTab === 'nama'
                        ? `Custom Nama Chocolate (${namaSplit === 1 ? '1 Flavour' : `${namaSplit} Flavours`}, 50 cubes)`
                        : activeTab === 'mendiants'
                          ? 'Custom Mendiant Coins Box (10 pcs)'
                          : 'Mixed Pralines & Mendiants Hamper (24 pcs)'}
                  </p>
                </div>
                <button
                  ref={previewCloseBtnRef}
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className={`min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center text-[15px] font-medium text-[#2C1D18] underline underline-offset-4 hover:text-[#6B232D] ${focusRing}`}
                  aria-label="Close preview"
                >
                  Close
                </button>
              </div>

              <div className="px-6 border-b border-[#E6DED3] flex flex-wrap gap-6 bg-[#FFFFFF]">
                {(
                  [
                    ['inside', 'Inside the Box'],
                    ['presentation', 'Gift Presentation'],
                    ['tasting', 'Tasting Card'],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => void openPreviewModal(tabId)}
                    className={`min-h-[48px] text-[15px] border-b-2 transition-colors ${focusRing} ${
                      previewTab === tabId
                        ? 'border-[#A67C3B] text-[#2C1D18] font-semibold'
                        : 'border-transparent text-[#5C4C44] hover:text-[#2C1D18]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="p-6 flex-1 overflow-auto flex items-center justify-center min-h-[280px] bg-[#F3EFE9]">
                {previewLoading || !previewUrl ? (
                  <p className="text-[16px] text-[#5C4C44]">Loading preview...</p>
                ) : (
                  <img
                    src={previewUrl}
                    alt={`Preview of your ${activeTabLabel}`}
                    className="max-h-[54vh] w-auto rounded-sm"
                  />
                )}
              </div>

              <div className="px-6 py-4 border-t border-[#E6DED3] bg-[#FFFFFF] flex flex-wrap items-center justify-end gap-4">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    download={`louis-aline-${activeTab === 'praline' ? box.id : activeTab}-${previewTab}.jpg`}
                    className={`min-h-[44px] inline-flex items-center text-[15px] font-medium text-[#2C1D18] underline underline-offset-4 hover:text-[#A67C3B] ${focusRing}`}
                  >
                    Download Image
                  </a>
                )}
                <button
                  type="button"
                  disabled={nextOrderDisabled}
                  aria-disabled={nextOrderDisabled}
                  onClick={() => {
                    setPreviewOpen(false);
                    void handlePlaceOrderClick();
                  }}
                  className={`min-h-[48px] px-6 rounded-sm text-[15px] font-semibold ${focusRing} ${
                    nextOrderDisabled
                      ? 'bg-[#F3EFE9] text-[#5C4C44] cursor-not-allowed'
                      : 'bg-[#2C1D18] text-[#FAF8F4] hover:bg-[#3d2a23]'
                  }`}
                >
                  Add to Bag
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
