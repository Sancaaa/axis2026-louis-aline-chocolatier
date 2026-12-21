import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStorefront } from '../../context/StorefrontContext';
import { cleanLedgerText, formatRp } from '../../lib/format';
import { ADMIN_INPUT, ADMIN_PRIMARY_BUTTON, ADMIN_SECONDARY_BUTTON, FOCUS_RING, UnderlineTabs } from '../../components/ui/admin';
import { AdminSelect } from '../../components/ui/select';

function getErrorMessage(err: unknown): string {
  if (err instanceof Response) {
    return `Server error (${err.status})`;
  }
  if (err && typeof err === 'object' && 'message' in err && typeof (err as Record<string, unknown>).message === 'string') {
    return (err as { message: string }).message;
  }
  if (typeof err === 'string') return err;
  return 'An unexpected error occurred.';
}

interface StudioPayload {
  boxes: Array<{
    id: string;
    name: string;
    shortLabel: string;
    pralineLine: string;
    priceIdr: number;
    slots: Array<{ x: number; y: number; shape: string }>;
    packagingStock: number;
    packagingCostIdr: number;
    isSeasonal: boolean;
    isActive: boolean;
  }>;
  themes: Array<{
    id: string;
    name: string;
    badge: string | null;
    ribbonPrimary: string;
    ribbonAccent: string;
    isActive: boolean;
  }>;
  packages: Array<{
    id: string;
    name: string;
    collection: string;
    priceIdr: number;
    estCogsIdr: number;
    estMarginPct: number;
    missingSkus: string[];
    isFeatured: boolean;
    isActive: boolean;
  }>;
  deliverySettings: {
    originAddress: string;
    instantBaseIdr: number;
    instantPerKmIdr: number;
    samedayBaseIdr: number;
    samedayPerKmIdr: number;
    scheduledBufferPct: number;
    scheduledBufferMinIdr: number;
  };
}

const inputCls = ADMIN_INPUT;

const labelCls = 'block text-sm font-medium text-[#2F140D] mb-1.5';

/** Alert strip: 8px dot + plain text on #F5EFEA, no tinted boxes, no left stripes. */
function AlertStrip({
  children,
  tone = 'danger',
  role = 'alert',
  actions,
}: {
  children: React.ReactNode;
  tone?: 'danger' | 'success';
  role?: 'alert' | 'status';
  actions?: React.ReactNode;
}) {
  return (
    <div role={role} className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex items-start gap-3 min-h-[44px]">
      <span
        className={`w-2 h-2 mt-[7px] rounded-full shrink-0 ${tone === 'danger' ? 'bg-[#8A2B36]' : 'bg-[#356343]'}`}
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">{children}</div>
      {actions ? <div className="flex items-center gap-2 shrink-0">{actions}</div> : null}
    </div>
  );
}

const TABS: Array<{ value: 'boxes' | 'themes' | 'catalog' | 'delivery'; label: string }> = [
  { value: 'boxes', label: 'Box Templates' },
  { value: 'themes', label: 'Themes & Toppers' },
  { value: 'catalog', label: 'Catalog & Margins' },
  { value: 'delivery', label: 'Delivery Rates' },
];

export function AdminStudioPage() {
  const { refresh } = useStorefront();
  const [tab, setTab] = useState<'boxes' | 'themes' | 'catalog' | 'delivery'>('boxes');
  const [data, setData] = useState<StudioPayload | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const bannerTimer = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dynamic New Box Builder
  const [boxName, setBoxName] = useState('');
  const [boxShort, setBoxShort] = useState('16');
  const [boxCols, setBoxCols] = useState(4);
  const [boxRows, setBoxRows] = useState(4);
  const [boxStyle, setBoxStyle] = useState<'cup' | 'molded'>('cup');
  const [boxShape, setBoxShape] = useState<'round' | 'heart' | 'leaf' | 'square'>('round');
  const [boxPrice, setBoxPrice] = useState('290000');
  const [boxPkgCost, setBoxPkgCost] = useState('32000');
  const [boxInitStock, setBoxInitStock] = useState('20');
  const [boxSeasonal, setBoxSeasonal] = useState(true);

  // Seasonal Theme Builder (defaults from DESIGN.md: burgundy ribbon + gold-rule accent)
  const [themeName, setThemeName] = useState('');
  const [themeBadge, setThemeBadge] = useState('Eid Limited');
  const [ribbonPrimary, setRibbonPrimary] = useState('#6b232d');
  const [ribbonAccent, setRibbonAccent] = useState('#9e6e24');
  const [themeTopperText, setThemeTopperText] = useState('Eid Mubarak');
  const [themeInsertPreset, setThemeInsertPreset] = useState('/assets/inserts/classic.jpg');

  // Delivery Settings
  const [delForm, setDelForm] = useState({
    instantBaseIdr: 14000,
    instantPerKmIdr: 3000,
    samedayBaseIdr: 12000,
    samedayPerKmIdr: 1500,
    scheduledBufferPct: 12,
    scheduledBufferMinIdr: 4000,
  });
  const [delFormLoaded, setDelFormLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<StudioPayload>('/api/admin/studio/all', { admin: true });
      setData(res);
      setError(null);
      if (res.deliverySettings) {
        setDelForm({
          instantBaseIdr: res.deliverySettings.instantBaseIdr,
          instantPerKmIdr: res.deliverySettings.instantPerKmIdr,
          samedayBaseIdr: res.deliverySettings.samedayBaseIdr,
          samedayPerKmIdr: res.deliverySettings.samedayPerKmIdr,
          scheduledBufferPct: res.deliverySettings.scheduledBufferPct,
          scheduledBufferMinIdr: res.deliverySettings.scheduledBufferMinIdr,
        });
        setDelFormLoaded(true);
      }
    } catch (err) {
      setError(getErrorMessage(err));
      setData(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (bannerTimer.current !== null) window.clearTimeout(bannerTimer.current);
    },
    []
  );

  const dismissError = () => setError(null);
  const retryLoad = () => void load();

  const notify = (msg: string) => {
    setBanner(msg);
    if (bannerTimer.current !== null) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => {
      bannerTimer.current = null;
      setBanner((c) => (c === msg ? null : c));
    }, 4500);
  };

  async function handleCreateBox(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const cell = 160;
      const pad = 24;
      const width = boxCols * cell + pad * 2;
      const height = boxRows * cell + pad * 2;
      const slots = Array.from({ length: boxCols * boxRows }, (_, i) => ({
        x: pad + (i % boxCols) * cell + cell / 2,
        y: pad + Math.floor(i / boxCols) * cell + cell / 2,
        shape: boxStyle === 'cup' ? 'cup' : boxShape,
        rot: 0,
      }));

      const res = await apiFetch<{ boxId: string; packagingSkuId: string }>('/api/admin/studio/boxes', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          name: boxName,
          shortLabel: boxShort,
          pralineLine: boxStyle === 'cup' ? 'mixed' : 'art',
          priceIdr: Number(boxPrice),
          width,
          height,
          themable: boxStyle === 'molded',
          cupGrid: boxStyle === 'cup' ? { cols: boxCols, rows: boxRows, cell, pad } : null,
          slots,
          isSeasonal: boxSeasonal,
          initialPackagingStock: Number(boxInitStock),
          packagingCostIdr: Number(boxPkgCost),
        }),
      });
      setBoxName('');
      setBoxShort('16');
      setBoxSeasonal(true);
      notify(`Created box "${res.boxId}" and registered packaging "${res.packagingSkuId}".`);
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleCreateTheme(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/admin/studio/themes', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          name: themeName,
          badge: themeBadge,
          insertImage: themeInsertPreset,
          sceneImage: '/assets/scenes/classic.jpg',
          ribbonPrimary,
          ribbonAccent,
          topperText: themeTopperText,
        }),
      });
      setThemeName('');
      notify('Published new seasonal theme and matching topper preset.');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleToggleCatalog(id: string, field: 'isActive' | 'isFeatured', val: boolean) {
    setError(null);
    try {
      await apiFetch(`/api/admin/studio/catalog/${id}`, {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ [field]: val }),
      });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleToggleTheme(id: string, isActive: boolean) {
    setError(null);
    try {
      await apiFetch(`/api/admin/studio/themes/${id}`, {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify({ isActive }),
      });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSaveDelivery(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/admin/studio/delivery-settings', {
        method: 'PATCH',
        admin: true,
        body: JSON.stringify(delForm),
      });
      notify('Updated Bali GoSend delivery rates.');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  // Error-only state (failed load, no data)
  if (!data && error) {
    return (
      <div className="space-y-8">
        <div className="pb-6 border-b border-[#E6DDD6]">
          <h1 className="font-semibold text-[#2F140D]">Box Studio</h1>
          <p className="text-sm text-[#5C4640] mt-1">
            Configure box templates, gift themes, catalog margins, and Bali delivery rates.
          </p>
        </div>

        <AlertStrip
          actions={
            <>
              <button type="button" onClick={retryLoad} className={`px-4 py-2.5 inline-flex items-center gap-1.5 ${ADMIN_SECONDARY_BUTTON}`}>
                <RotateCcw className="w-4 h-4" /> Try Again
              </button>
              <button
                type="button"
                onClick={dismissError}
                className={`p-2 text-[#5C4640] hover:text-[#2F140D] rounded-[6px] min-w-[44px] min-h-[44px] transition-colors ${FOCUS_RING}`}
                aria-label="Dismiss error"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          }
        >
          <p className="font-medium">Failed to load Box Studio</p>
          <p className="mt-1 text-sm text-[#5C4640]">{error}</p>
        </AlertStrip>
      </div>
    );
  }

  // Loading state
  if (!data) {
    return (
      <div className="py-24 text-center">
        <p className="text-sm text-[#5C4640]">Loading box studio...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E6DDD6]">
        <h1 className="font-semibold text-[#2F140D]">Box Studio</h1>
        <p className="text-sm text-[#5C4640] mt-1">
          Configure box templates, gift themes, catalog margins, and Bali delivery rates.
        </p>
      </div>

      {banner && (
        <AlertStrip role="status" tone="success">
          <span>{banner}</span>
        </AlertStrip>
      )}

      {error && (
        <AlertStrip
          actions={
            <button type="button" onClick={dismissError} className={`px-4 py-2.5 ${ADMIN_SECONDARY_BUTTON}`}>
              Dismiss
            </button>
          }
        >
          <p className="font-medium">Operation failed</p>
          <p className="mt-1 text-sm text-[#5C4640]">{error}</p>
        </AlertStrip>
      )}

      {/* Underline-only tabs */}
      <div className="overflow-x-auto no-scrollbar">
        <UnderlineTabs label="Box Studio sections" value={tab} onChange={setTab} options={TABS} />
      </div>

      {/* TAB 1: BOX TEMPLATES */}
      {tab === 'boxes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <form onSubmit={handleCreateBox} className="lg:col-span-5 space-y-5 min-w-0">
            <div className="pb-3 border-b border-[#E6DDD6]">
              <h2 className="font-semibold text-[#2F140D]">New Box Template</h2>
              <p className="text-sm text-[#5C4640] mt-1">
                Creates a tray layout and adds its packaging item to inventory.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 min-w-0">
                <label htmlFor="box-name" className={labelCls}>
                  Box Name
                </label>
                <input
                  id="box-name"
                  required
                  value={boxName}
                  onChange={(e) => setBoxName(e.target.value)}
                  placeholder="Eid Royale 16 Pralines"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="box-short" className={labelCls}>
                  Short Label
                </label>
                <input
                  id="box-short"
                  required
                  maxLength={5}
                  value={boxShort}
                  onChange={(e) => setBoxShort(e.target.value)}
                  className={`${inputCls} tabular-price text-center font-medium`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="min-w-0">
                <label htmlFor="box-cols" className={labelCls}>
                  Columns ({boxCols})
                </label>
                <input
                  id="box-cols"
                  type="range"
                  min={2}
                  max={6}
                  value={boxCols}
                  onChange={(e) => setBoxCols(Number(e.target.value))}
                  className={`w-full accent-[#2F140D] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label htmlFor="box-rows" className={labelCls}>
                  Rows ({boxRows})
                </label>
                <input
                  id="box-rows"
                  type="range"
                  min={2}
                  max={5}
                  value={boxRows}
                  onChange={(e) => setBoxRows(Number(e.target.value))}
                  className={`w-full accent-[#2F140D] ${FOCUS_RING}`}
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] tabular-price">
              Grid: {boxCols} x {boxRows} = {boxCols * boxRows} spaces
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="min-w-0">
                <label htmlFor="box-style" className={labelCls}>
                  Tray Type
                </label>
                <AdminSelect
                  id="box-style"
                  value={boxStyle}
                  onValueChange={(v) => setBoxStyle(v as 'cup' | 'molded')}
                  options={[
                    { value: 'cup', label: 'Paper Cups' },
                    { value: 'molded', label: 'Molded Tray' },
                  ]}
                />
              </div>
              {boxStyle === 'molded' && (
                <div>
                  <label htmlFor="box-shape" className={labelCls}>
                    Shape
                  </label>
                  <AdminSelect
                    id="box-shape"
                    value={boxShape}
                    onValueChange={(v) => setBoxShape(v as 'round' | 'heart' | 'leaf' | 'square')}
                    options={[
                      { value: 'round', label: 'Round' },
                      { value: 'heart', label: 'Heart' },
                      { value: 'leaf', label: 'Leaf' },
                      { value: 'square', label: 'Square' },
                    ]}
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="min-w-0">
                <label htmlFor="box-price" className={labelCls}>
                  Price (IDR)
                </label>
                <input
                  id="box-price"
                  type="number"
                  required
                  value={boxPrice}
                  onChange={(e) => setBoxPrice(e.target.value)}
                  className={`${inputCls} tabular-price`}
                />
              </div>
              <div>
                <label htmlFor="box-pkg-cost" className={labelCls}>
                  Box Cost
                </label>
                <input
                  id="box-pkg-cost"
                  type="number"
                  required
                  value={boxPkgCost}
                  onChange={(e) => setBoxPkgCost(e.target.value)}
                  className={`${inputCls} tabular-price`}
                />
              </div>
              <div>
                <label htmlFor="box-init-stock" className={labelCls}>
                  Start Stock
                </label>
                <input
                  id="box-init-stock"
                  type="number"
                  required
                  value={boxInitStock}
                  onChange={(e) => setBoxInitStock(e.target.value)}
                  className={`${inputCls} tabular-price`}
                />
              </div>
            </div>
            <label htmlFor="box-seasonal" className="flex items-center gap-2.5 text-sm text-[#2F140D] cursor-pointer min-h-[44px]">
              <input
                id="box-seasonal"
                type="checkbox"
                checked={boxSeasonal}
                onChange={(e) => setBoxSeasonal(e.target.checked)}
                className={`w-4 h-4 accent-[#2F140D] ${FOCUS_RING}`}
              />
              <span>Mark as seasonal edition</span>
            </label>
            <button type="submit" className={`w-full px-6 py-3 ${ADMIN_PRIMARY_BUTTON}`}>
              Publish Box Template
            </button>
          </form>

          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="pb-3 border-b border-[#E6DDD6] flex items-baseline justify-between gap-3">
              <h2 className="font-semibold text-[#2F140D]">Active Box Templates</h2>
              <span className="text-sm text-[#5C4640] tabular-price">{data.boxes.length} formats</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-[#E6DDD6] text-[#5C4640]">
                    <th scope="col" className="py-3 pr-3 font-medium whitespace-nowrap">
                      Box
                    </th>
                    <th scope="col" className="py-3 px-3 font-medium whitespace-nowrap">
                      Line
                    </th>
                    <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                      Spaces
                    </th>
                    <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                      Price
                    </th>
                    <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                      Stock
                    </th>
                    <th scope="col" className="py-3 pl-3 font-medium text-right whitespace-nowrap">
                      Type
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD6]">
                  {data.boxes.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F5EFEA]/60 transition-colors">
                      <th scope="row" className="py-3 pr-3 font-medium text-[#2F140D] whitespace-nowrap">
                        {cleanLedgerText(b.name)}
                      </th>
                      <td className="py-3 px-3 text-[#5C4640] capitalize whitespace-nowrap">
                        {b.pralineLine}
                      </td>
                      <td className="py-3 px-3 text-right tabular-price text-[#2F140D] whitespace-nowrap">
                        {b.slots.length}
                      </td>
                      <td className="py-3 px-3 text-right tabular-price font-semibold text-[#2F140D] whitespace-nowrap">
                        {formatRp(b.priceIdr)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-price text-[#5C4640] whitespace-nowrap">
                        {b.packagingStock}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 text-[#2F140D]">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              b.isSeasonal ? 'bg-[#8E5E1E]' : 'bg-[#356343]'
                            }`}
                          />
                          <span>{b.isSeasonal ? 'Seasonal' : 'Core'}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: THEMES & TOPPERS */}
      {tab === 'themes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <form onSubmit={handleCreateTheme} className="lg:col-span-5 space-y-5 min-w-0">
            <div className="pb-3 border-b border-[#E6DDD6]">
              <h2 className="font-semibold text-[#2F140D]">New Theme</h2>
            </div>
            <div>
              <label htmlFor="theme-name" className={labelCls}>
                Theme Name
              </label>
              <input
                id="theme-name"
                required
                value={themeName}
                onChange={(e) => setThemeName(e.target.value)}
                placeholder="Eid Emerald"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="min-w-0">
                <label htmlFor="theme-badge" className={labelCls}>
                  Label
                </label>
                <input
                  id="theme-badge"
                  value={themeBadge}
                  onChange={(e) => setThemeBadge(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="theme-topper" className={labelCls}>
                  Topper Text
                </label>
                <input
                  id="theme-topper"
                  value={themeTopperText}
                  onChange={(e) => setThemeTopperText(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="min-w-0">
                <label htmlFor="theme-primary" className={labelCls}>
                  Ribbon Primary
                </label>
                <input
                  id="theme-primary"
                  type="color"
                  value={ribbonPrimary}
                  onChange={(e) => setRibbonPrimary(e.target.value)}
                  className={`w-full h-11 rounded-[6px] border border-[#9B867B] bg-white cursor-pointer p-1 ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label htmlFor="theme-accent" className={labelCls}>
                  Ribbon Accent
                </label>
                <input
                  id="theme-accent"
                  type="color"
                  value={ribbonAccent}
                  onChange={(e) => setRibbonAccent(e.target.value)}
                  className={`w-full h-11 rounded-[6px] border border-[#9B867B] bg-white cursor-pointer p-1 ${FOCUS_RING}`}
                />
              </div>
            </div>
            <div>
              <label htmlFor="theme-insert" className={labelCls}>
                Insert Artwork
              </label>
              <AdminSelect
                id="theme-insert"
                value={themeInsertPreset}
                onValueChange={setThemeInsertPreset}
                options={[
                  { value: '/assets/inserts/classic.jpg', label: 'Classic Espresso Wood' },
                  { value: '/assets/inserts/love.jpg', label: 'Romantic Rose' },
                  { value: '/assets/inserts/birthday.jpg', label: 'Birthday Celebration' },
                  { value: '/assets/inserts/thankyou.jpg', label: 'Botanical Thank You' },
                ]}
              />
            </div>
            <button type="submit" className={`w-full px-6 py-3 ${ADMIN_PRIMARY_BUTTON}`}>
              Publish Theme
            </button>
          </form>

          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="pb-3 border-b border-[#E6DDD6] flex items-baseline justify-between gap-3">
              <h2 className="font-semibold text-[#2F140D]">Themes</h2>
              <span className="text-sm text-[#5C4640] tabular-price">{data.themes.length} themes</span>
            </div>
            <div className="divide-y divide-[#E6DDD6]">
              {data.themes.map((t) => (
                <div key={t.id} className="py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="w-10 h-10 rounded-[6px] shrink-0"
                      style={{
                        // Swatch gradient is data-driven: it renders the saved ribbon pair (primary, accent).
                        background: `linear-gradient(135deg, ${t.ribbonPrimary}, ${t.ribbonAccent})`,
                      }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-[#2F140D] truncate">{cleanLedgerText(t.name)}</div>
                      <div className="text-sm text-[#5C4640]">{cleanLedgerText(t.badge || 'Permanent')}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-2 text-sm text-[#2F140D]">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          t.isActive ? 'bg-[#356343]' : 'bg-[#8E5E1E]'
                        }`}
                      />
                      <span>{t.isActive ? 'Active' : 'Inactive'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleTheme(t.id, !t.isActive)}
                      className={`inline-flex items-center min-h-[44px] px-3 text-sm text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:text-[#6B232D] transition-colors rounded-[6px] ${FOCUS_RING}`}
                      aria-label={t.isActive ? `Deactivate ${cleanLedgerText(t.name)}` : `Activate ${cleanLedgerText(t.name)}`}
                    >
                      {t.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CATALOG & MARGINS */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="pb-3 border-b border-[#E6DDD6] flex items-baseline justify-between gap-3">
            <h2 className="font-semibold text-[#2F140D]">Catalog &amp; Margins</h2>
            <span className="text-sm text-[#5C4640] tabular-price">{data.packages.length} products</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-[#E6DDD6] text-[#5C4640]">
                  <th scope="col" className="py-3 pr-3 font-medium whitespace-nowrap">
                    Product
                  </th>
                  <th scope="col" className="py-3 px-3 font-medium whitespace-nowrap">
                    Collection
                  </th>
                  <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                    Retail Price
                  </th>
                  <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                    Cost
                  </th>
                  <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">
                    Margin
                  </th>
                  <th scope="col" className="py-3 px-3 font-medium whitespace-nowrap">
                    Stock Health
                  </th>
                  <th scope="col" className="py-3 pl-3 font-medium text-right whitespace-nowrap">
                    Visibility
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD6]">
                {data.packages.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F5EFEA]/60 transition-colors">
                    <th scope="row" className="py-3 pr-3 font-medium text-[#2F140D] whitespace-nowrap">
                      {cleanLedgerText(p.name)}
                    </th>
                    <td className="py-3 px-3 text-[#5C4640] whitespace-nowrap">{cleanLedgerText(p.collection)}</td>
                    <td className="py-3 px-3 text-right tabular-price font-semibold text-[#2F140D] whitespace-nowrap">
                      {formatRp(p.priceIdr)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-price text-[#5C4640] whitespace-nowrap">
                      {formatRp(p.estCogsIdr)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right tabular-price font-semibold whitespace-nowrap ${
                        p.estMarginPct < 48 ? 'text-[#8A2B36]' : 'text-[#356343]'
                      }`}
                    >
                      {p.estMarginPct}%
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {p.missingSkus.length > 0 ? (
                        <span className="inline-flex items-center gap-2 text-[#2F140D]">
                          <span className="w-2 h-2 rounded-full bg-[#8E5E1E] shrink-0" />
                          <span>Low: {p.missingSkus[0]}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2 text-[#2F140D]">
                          <span className="w-2 h-2 rounded-full bg-[#356343] shrink-0" />
                          <span>Ready</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleToggleCatalog(p.id, 'isActive', !p.isActive)}
                        aria-label={p.isActive ? `Hide ${cleanLedgerText(p.name)}` : `Show ${cleanLedgerText(p.name)}`}
                        title={p.isActive ? 'Visible — click to hide' : 'Hidden — click to show'}
                        className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 text-[#2F140D] hover:text-[#6B232D] transition-colors rounded-[6px] ${FOCUS_RING}`}
                      >
                        {p.isActive ? (
                          <Eye className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <EyeOff className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DELIVERY RATES */}
      {tab === 'delivery' && (
        <form onSubmit={handleSaveDelivery} className="max-w-xl space-y-6">
          <div className="space-y-1.5 pb-4 border-b border-[#E6DDD6]">
            <h2 className="font-semibold text-[#2F140D]">Bali Delivery Rates</h2>
            <p className="text-sm text-[#5C4640]">
              Origin: <span className="text-[#2F140D] font-medium">{data.deliverySettings?.originAddress}</span> (9:00 AM to 7:00 PM WITA).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="del-instant-base" className={labelCls}>
                Instant Base (0 to 4 km, IDR)
              </label>
              <input
                id="del-instant-base"
                type="number"
                required
                min={0}
                value={delForm.instantBaseIdr}
                onChange={(e) => setDelForm({ ...delForm, instantBaseIdr: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
              <p className="mt-1 text-xs text-[#5C4640] tabular-price">{formatRp(delForm.instantBaseIdr)}</p>
            </div>
            <div>
              <label htmlFor="del-instant-km" className={labelCls}>
                Instant Per km (IDR)
              </label>
              <input
                id="del-instant-km"
                type="number"
                required
                min={0}
                value={delForm.instantPerKmIdr}
                onChange={(e) => setDelForm({ ...delForm, instantPerKmIdr: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
              <p className="mt-1 text-xs text-[#5C4640] tabular-price">{formatRp(delForm.instantPerKmIdr)}</p>
            </div>
            <div>
              <label htmlFor="del-sameday-base" className={labelCls}>
                Same-Day Base (0 to 4 km, IDR)
              </label>
              <input
                id="del-sameday-base"
                type="number"
                required
                min={0}
                value={delForm.samedayBaseIdr}
                onChange={(e) => setDelForm({ ...delForm, samedayBaseIdr: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
              <p className="mt-1 text-xs text-[#5C4640] tabular-price">{formatRp(delForm.samedayBaseIdr)}</p>
            </div>
            <div>
              <label htmlFor="del-sameday-km" className={labelCls}>
                Same-Day Per km (IDR)
              </label>
              <input
                id="del-sameday-km"
                type="number"
                required
                min={0}
                value={delForm.samedayPerKmIdr}
                onChange={(e) => setDelForm({ ...delForm, samedayPerKmIdr: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
              <p className="mt-1 text-xs text-[#5C4640] tabular-price">{formatRp(delForm.samedayPerKmIdr)}</p>
            </div>
            <div>
              <label htmlFor="del-buffer-pct" className={labelCls}>
                Scheduled Buffer (%)
              </label>
              <input
                id="del-buffer-pct"
                type="number"
                required
                min={0}
                max={100}
                value={delForm.scheduledBufferPct}
                onChange={(e) => setDelForm({ ...delForm, scheduledBufferPct: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
            </div>
            <div>
              <label htmlFor="del-buffer-min" className={labelCls}>
                Minimum Buffer (IDR)
              </label>
              <input
                id="del-buffer-min"
                type="number"
                required
                min={0}
                value={delForm.scheduledBufferMinIdr}
                onChange={(e) => setDelForm({ ...delForm, scheduledBufferMinIdr: Number(e.target.value) })}
                className={`${inputCls} tabular-price font-medium`}
              />
              <p className="mt-1 text-xs text-[#5C4640] tabular-price">{formatRp(delForm.scheduledBufferMinIdr)}</p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!delFormLoaded}
            className={`px-6 py-3 ${ADMIN_PRIMARY_BUTTON} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {delFormLoaded ? 'Save Delivery Rates' : 'Loading rates...'}
          </button>
        </form>
      )}
    </div>
  );
}
