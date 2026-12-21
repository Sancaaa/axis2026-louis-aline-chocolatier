import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cleanLedgerText, formatRp, formatShortDate } from '../../lib/format';
import { useStorefront } from '../../context/StorefrontContext';
import type { FlavourFlagKey, FlavourFlags } from '../../types';
import { Dialog } from '../../components/ui/overlay';
import { AdminSelect } from '../../components/ui/select';
import { DatePicker } from '../../components/ui/date-picker';
import {
  ADMIN_INPUT,
  ADMIN_PRIMARY_BUTTON,
  ADMIN_SECONDARY_BUTTON,
  AdminPageHeader,
  FOCUS_RING,
  UnderlineTabs,
} from '../../components/ui/admin';
import {
  AdminIngredientsRecipesTab,
  type RecipeLine,
  type RecipeRawMaterial,
  type RecipeSkuSummary,
} from './AdminIngredientsRecipesTab';

type FlavourCategory = 'art_praline' | 'passion_praline' | 'nama' | 'mendiant';
type IngredientsTab = 'flavours' | 'raw' | 'recipes';
type CategoryFilter = 'all' | FlavourCategory;
type RawUnit = 'g' | 'ml' | 'pcs';
type RawStatusFilter = 'all' | 'in' | 'low' | 'out';

interface AdminFlavourProfile {
  key: string;
  id: string;
  skuId: string | null;
  category: FlavourCategory;
  name: string;
  desc: string;
  keyIngredients: string[];
  flags: FlavourFlags;
  sortOrder: number;
}

interface AdminRawMaterial {
  id: string;
  name: string;
  unit: RawUnit;
  stockQty: number;
  reorderLevel: number;
  weightedAvgCost: number;
  lastUnitCost: number;
  prevUnitCost: number;
  shelfLifeDays: number | null;
  updatedAt: string;
  priceDeltaPct: number;
  isLowStock: boolean;
}

interface AdminRecentPurchase {
  id: string;
  rawMaterialId: string;
  rawMaterialName: string;
  unit: RawUnit;
  supplier: string;
  qtyPurchased: number;
  totalCostIdr: number;
  unitCostIdr: number;
  note: string;
  expiryDate: string | null;
  remainingQty: number;
  createdAt: string;
}

interface IngredientsOverview {
  flavourProfiles: AdminFlavourProfile[];
  rawMaterials: AdminRawMaterial[];
  recentPurchases: AdminRecentPurchase[];
  recipesBySku: Record<string, RecipeLine[]>;
  skus: RecipeSkuSummary[];
  filters: unknown[];
}

interface RawFormState {
  name: string;
  unit: RawUnit;
  reorderLevel: string;
  shelfLifeDays: string;
  initialUnitCost: string;
}

type RawField = 'name' | 'unit' | 'reorderLevel' | 'shelfLifeDays' | 'initialUnitCost';
type RawFieldErrors = Partial<Record<RawField, string>>;
type RawEditorState = { mode: 'create' } | { mode: 'edit'; raw: AdminRawMaterial };

interface PurchaseFormState {
  rawMaterialId: string;
  supplier: string;
  qtyPurchased: string;
  totalCostIdr: string;
  expiryDate: string;
  note: string;
}

type PurchaseField = 'rawMaterialId' | 'supplier' | 'qtyPurchased' | 'totalCostIdr';
type PurchaseFieldErrors = Partial<Record<PurchaseField, string>>;

interface ProfileFormState {
  category: FlavourCategory;
  id: string;
  name: string;
  desc: string;
  keyIngredientsText: string;
  flags: FlavourFlags;
  skuId: string;
  sortOrder: string;
}

type ProfileField = 'id' | 'name' | 'desc' | 'keyIngredients' | 'sortOrder' | 'skuId';
type FieldErrors = Partial<Record<ProfileField, string>>;
type EditorState = { mode: 'create' } | { mode: 'edit'; profile: AdminFlavourProfile };

const PANEL = 'bg-white border border-[#E6DDD6] rounded-[10px] shadow-card';
const FIELD_LABEL = 'block text-sm font-medium text-[#2F140D] mb-1.5';
const FIELD_HELPER = 'mt-1.5 text-xs text-[#5C4640]';
const FIELD_ERROR = 'mt-1.5 text-sm text-[#8A2B36]';

const CATEGORY_LABELS: Record<FlavourCategory, string> = {
  art_praline: 'Art Praline',
  passion_praline: 'Passion Praline',
  nama: 'Nama',
  mendiant: 'Mendiant',
};

const CATEGORY_OPTIONS: Array<{ value: FlavourCategory; label: string }> = [
  { value: 'art_praline', label: CATEGORY_LABELS.art_praline },
  { value: 'passion_praline', label: CATEGORY_LABELS.passion_praline },
  { value: 'nama', label: CATEGORY_LABELS.nama },
  { value: 'mendiant', label: CATEGORY_LABELS.mendiant },
];

const CATEGORY_FILTER_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: 'All categories' },
  ...CATEGORY_OPTIONS,
];

const RAW_UNIT_OPTIONS: Array<{ value: RawUnit; label: string }> = [
  { value: 'g', label: 'g (grams)' },
  { value: 'ml', label: 'ml (millilitres)' },
  { value: 'pcs', label: 'pcs (pieces)' },
];

const RAW_STATUS_FILTER_OPTIONS: Array<{ value: RawStatusFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'in', label: 'In stock' },
  { value: 'low', label: 'Low stock' },
  { value: 'out', label: 'Out of stock' },
];

const RAW_STATUS_KEY: Record<number, string> = { 0: 'out', 1: 'low', 2: 'in' };

function rawStockState(raw: AdminRawMaterial) {
  if (raw.stockQty <= 0) {
    return { priority: 0, dot: 'bg-[#8A2B36]', label: 'Out of stock' };
  }
  if (raw.isLowStock || raw.stockQty <= raw.reorderLevel) {
    return { priority: 1, dot: 'bg-[#8E5E1E]', label: 'Low stock' };
  }
  return { priority: 2, dot: 'bg-[#356343]', label: 'In stock' };
}

function formatRawShelfLife(days: number | null): string {
  return days == null ? 'No expiry' : `${days} days`;
}

function formatPriceDelta(raw: AdminRawMaterial): string {
  if (raw.prevUnitCost <= 0 || raw.priceDeltaPct === 0) return 'No change';
  const sign = raw.priceDeltaPct > 0 ? '+' : '';
  return `${sign}${raw.priceDeltaPct}%`;
}

function refreshAdminNav(): void {
  window.dispatchEvent(new Event('admin:nav-refresh'));
}

const FLAG_OPTIONS: Array<{ key: FlavourFlagKey; label: string }> = [
  { key: 'nuts', label: 'Nuts' },
  { key: 'fruit', label: 'Fruit' },
  { key: 'alcohol', label: 'Alcohol' },
  { key: 'dairy', label: 'Dairy' },
  { key: 'gluten', label: 'Gluten' },
  { key: 'coffee', label: 'Coffee' },
];

function emptyFlags(): FlavourFlags {
  return { nuts: false, fruit: false, alcohol: false, dairy: false, gluten: false, coffee: false };
}

function parseIngredientLabels(text: string): string[] {
  return text
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? cleanLedgerText(err.message) : fallback;
}

function AlertStrip({
  children,
  tone = 'error',
  actions,
}: {
  children: React.ReactNode;
  tone?: 'error' | 'success';
  actions?: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex flex-wrap items-center justify-between gap-3"
    >
      <p className="inline-flex items-start gap-2.5">
        <span
          className={`w-2 h-2 mt-[7px] rounded-full shrink-0 ${
            tone === 'error' ? 'bg-[#8A2B36]' : 'bg-[#356343]'
          }`}
          aria-hidden="true"
        />
        <span>{children}</span>
      </p>
      {actions}
    </div>
  );
}

function DialogHeader({
  title,
  description,
  onClose,
  closeDisabled,
}: {
  title: string;
  description: string;
  onClose: () => void;
  closeDisabled?: boolean;
}) {
  return (
    <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E6DDD6] flex items-start justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <h2 className="font-semibold text-[#2F140D]">{title}</h2>
        <p className="text-sm text-[#5C4640]">{description}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        disabled={closeDisabled}
        aria-label={`Close ${title.toLowerCase()}`}
        className={`w-11 h-11 -mr-2 flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function AdminIngredientsPage() {
  const { refresh } = useStorefront();
  const [overview, setOverview] = useState<IngredientsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<IngredientsTab>('flavours');

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [form, setForm] = useState<ProfileFormState | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminFlavourProfile | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [rawQuery, setRawQuery] = useState('');
  const [rawStatusFilter, setRawStatusFilter] = useState<RawStatusFilter>('all');

  const [rawEditor, setRawEditor] = useState<RawEditorState | null>(null);
  const [rawForm, setRawForm] = useState<RawFormState | null>(null);
  const [rawFieldErrors, setRawFieldErrors] = useState<RawFieldErrors>({});
  const [rawDialogError, setRawDialogError] = useState<string | null>(null);
  const [rawSaving, setRawSaving] = useState(false);

  const [rawDeleteTarget, setRawDeleteTarget] = useState<AdminRawMaterial | null>(null);
  const [rawDeleteError, setRawDeleteError] = useState<string | null>(null);
  const [rawDeleting, setRawDeleting] = useState(false);

  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState<PurchaseFormState | null>(null);
  const [purchaseFieldErrors, setPurchaseFieldErrors] = useState<PurchaseFieldErrors>({});
  const [purchaseDialogError, setPurchaseDialogError] = useState<string | null>(null);
  const [purchaseSaving, setPurchaseSaving] = useState(false);

  const [exporting, setExporting] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);

  const clearBannerTimer = () => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
  };

  useEffect(() => clearBannerTimer, []);

  const notify = useCallback((message: string) => {
    setError(null);
    setBanner(message);
    clearBannerTimer();
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setBanner((current) => (current === message ? null : current));
    }, 6000);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<IngredientsOverview>('/api/admin/ingredients/overview', { admin: true });
      setOverview(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(getErrorMessage(err, 'Unable to load ingredients. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const profiles = overview?.flavourProfiles ?? [];
  const skus = overview?.skus ?? [];
  const skuMap = useMemo(() => {
    const map = new Map<string, RecipeSkuSummary>();
    for (const sku of skus) map.set(sku.id, sku);
    return map;
  }, [skus]);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const filteredProfiles = profiles.filter((profile) => {
    if (categoryFilter !== 'all' && profile.category !== categoryFilter) return false;
    if (!normalizedQuery) return true;
    const haystack = `${profile.name} ${profile.keyIngredients.join(' ')}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
  const hasActiveFilter = trimmedQuery !== '' || categoryFilter !== 'all';

  const clearFilters = () => {
    setQuery('');
    setCategoryFilter('all');
  };

  const raws = overview?.rawMaterials ?? [];
  const recentPurchases = overview?.recentPurchases ?? [];
  const trimmedRawQuery = rawQuery.trim();
  const normalizedRawQuery = trimmedRawQuery.toLowerCase();
  const filteredRaws = raws
    .map((raw, index) => ({ raw, index, state: rawStockState(raw) }))
    .filter(({ raw, state }) => {
      if (rawStatusFilter !== 'all' && RAW_STATUS_KEY[state.priority] !== rawStatusFilter) return false;
      if (!normalizedRawQuery) return true;
      return `${cleanLedgerText(raw.name)} ${raw.id}`.toLowerCase().includes(normalizedRawQuery);
    })
    .sort((a, b) => a.state.priority - b.state.priority || a.index - b.index);
  const filteredPurchases = recentPurchases.filter((purchase) => {
    if (!normalizedRawQuery) return true;
    const haystack = `${cleanLedgerText(purchase.rawMaterialName)} ${cleanLedgerText(purchase.supplier)} ${cleanLedgerText(purchase.note)}`;
    return haystack.toLowerCase().includes(normalizedRawQuery);
  });
  const hasRawFilter = trimmedRawQuery !== '' || rawStatusFilter !== 'all';
  const lowStockRawCount = raws.filter((raw) => rawStockState(raw).priority <= 1).length;
  const rawPurchaseOptions = raws.map((raw) => ({
    value: raw.id,
    label: `${cleanLedgerText(raw.name)} (${raw.stockQty.toLocaleString('id-ID')} ${raw.unit})`,
  }));
  const selectedPurchaseRaw = purchaseForm ? raws.find((raw) => raw.id === purchaseForm.rawMaterialId) : undefined;

  const clearRawFilters = () => {
    setRawQuery('');
    setRawStatusFilter('all');
  };

  const skuOptions = useMemo(
    () => [
      { value: '', label: 'No linked SKU' },
      ...skus.map((sku) => ({ value: sku.id, label: `${cleanLedgerText(sku.name)} (${sku.id})` })),
    ],
    [skus]
  );

  function openCreate() {
    const maxSort = profiles.reduce((max, profile) => Math.max(max, profile.sortOrder), -1);
    setEditor({ mode: 'create' });
    setForm({
      category: 'art_praline',
      id: '',
      name: '',
      desc: '',
      keyIngredientsText: '',
      flags: emptyFlags(),
      skuId: '',
      sortOrder: String(maxSort + 1),
    });
    setFieldErrors({});
    setDialogError(null);
  }

  function openEdit(profile: AdminFlavourProfile) {
    setEditor({ mode: 'edit', profile });
    setForm({
      category: profile.category,
      id: profile.id,
      name: profile.name,
      desc: profile.desc,
      keyIngredientsText: profile.keyIngredients.join(', '),
      flags: { ...profile.flags },
      skuId: profile.skuId ?? '',
      sortOrder: String(profile.sortOrder ?? 0),
    });
    setFieldErrors({});
    setDialogError(null);
  }

  function closeEditor() {
    if (saving) return;
    setEditor(null);
    setForm(null);
    setFieldErrors({});
    setDialogError(null);
  }

  function clearFieldError(field: ProfileField) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validateForm(state: ProfileFormState, currentEditor: EditorState): FieldErrors {
    const errors: FieldErrors = {};
    const id = state.id.trim();
    if (currentEditor.mode === 'create') {
      if (!id) {
        errors.id = 'Enter an identifier for this flavour.';
      } else if (!/^[a-z0-9-]+$/.test(id)) {
        errors.id = 'Identifier must use lowercase letters, digits, and hyphens only.';
      } else {
        const key = `${state.category}:${id}`;
        if (profiles.some((profile) => profile.key === key)) {
          errors.id = 'A flavour profile with this category and identifier already exists.';
        }
      }
    }
    if (!state.name.trim()) {
      errors.name = 'Enter a display name for this flavour.';
    }
    if (state.name.trim().length > 120) {
      errors.name = 'Keep the display name to 120 characters or fewer.';
    }
    if (state.desc.trim().length > 1000) {
      errors.desc = 'Keep the description to 1000 characters or fewer.';
    }
    const labels = parseIngredientLabels(state.keyIngredientsText);
    if (labels.length > 30) {
      errors.keyIngredients = 'Add 30 ingredient labels or fewer.';
    }
    const sortTrim = state.sortOrder.trim();
    const sortNumber = Number(sortTrim);
    if (sortTrim === '' || !Number.isInteger(sortNumber) || sortNumber < 0) {
      errors.sortOrder = 'Sort order must be a whole number of zero or more.';
    }
    if (state.skuId && !skuMap.has(state.skuId)) {
      errors.skuId = 'Choose a linked SKU from the list, or leave it unlinked.';
    }
    return errors;
  }

  async function submitProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editor || !form) return;
    const errors = validateForm(form, editor);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setDialogError('Check the highlighted fields and try again.');
      return;
    }
    setDialogError(null);
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        desc: form.desc.trim(),
        keyIngredients: parseIngredientLabels(form.keyIngredientsText),
        flags: form.flags,
        skuId: form.skuId ? form.skuId : null,
        sortOrder: Number(form.sortOrder.trim()),
      };
      if (editor.mode === 'create') {
        const created = await apiFetch<AdminFlavourProfile>('/api/admin/ingredients/flavour-profiles', {
          method: 'POST',
          admin: true,
          body: JSON.stringify({ category: form.category, id: form.id.trim(), ...payload }),
        });
        await loadOverview();
        await refresh();
        refreshAdminNav();
        setEditor(null);
        setForm(null);
        notify(`Created ${cleanLedgerText(created.name)}. The live storefront now shows this flavour profile.`);
      } else {
        const updated = await apiFetch<AdminFlavourProfile>(
          `/api/admin/ingredients/flavour-profiles/${encodeURIComponent(editor.profile.key)}`,
          {
            method: 'PATCH',
            admin: true,
            body: JSON.stringify(payload),
          }
        );
        await loadOverview();
        await refresh();
        refreshAdminNav();
        setEditor(null);
        setForm(null);
        notify(`Saved ${cleanLedgerText(updated.name)}. The storefront and linked SKU flags are updated.`);
      }
    } catch (err) {
      setDialogError(getErrorMessage(err, 'Unable to save this flavour profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  function openDelete(profile: AdminFlavourProfile) {
    setDeleteTarget(profile);
    setDeleteError(null);
  }

  function closeDelete() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/admin/ingredients/flavour-profiles/${encodeURIComponent(deleteTarget.key)}`, {
        method: 'DELETE',
        admin: true,
      });
      const removedName = cleanLedgerText(deleteTarget.name);
      await loadOverview();
      await refresh();
      refreshAdminNav();
      setDeleteTarget(null);
      notify(`Deleted ${removedName}. Its SKU stays in inventory and allergen flags were recalculated.`);
    } catch (err) {
      setDeleteError(getErrorMessage(err, 'Unable to delete this flavour profile. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const doc = await apiFetch<{ version: number; exportedAt?: string; filters: unknown[]; items: unknown[] }>(
        '/api/admin/ingredients/flavour-profiles/export',
        { admin: true }
      );
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName = `flavour-profiles-${dateStamp}.json`;
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Downloaded ${fileName} with ${doc.items.length} live flavour profiles.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to export flavour profiles. Please try again.'));
    } finally {
      setExporting(false);
    }
  }

  function openRawCreate() {
    setRawEditor({ mode: 'create' });
    setRawForm({ name: '', unit: 'g', reorderLevel: '0', shelfLifeDays: '', initialUnitCost: '0' });
    setRawFieldErrors({});
    setRawDialogError(null);
  }

  function openRawEdit(raw: AdminRawMaterial) {
    setRawEditor({ mode: 'edit', raw });
    setRawForm({
      name: raw.name,
      unit: raw.unit,
      reorderLevel: String(raw.reorderLevel),
      shelfLifeDays: raw.shelfLifeDays == null ? '' : String(raw.shelfLifeDays),
      initialUnitCost: '',
    });
    setRawFieldErrors({});
    setRawDialogError(null);
  }

  function closeRawEditor() {
    if (rawSaving) return;
    setRawEditor(null);
    setRawForm(null);
    setRawFieldErrors({});
    setRawDialogError(null);
  }

  function clearRawFieldError(field: RawField) {
    setRawFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validateRawForm(state: RawFormState, currentEditor: RawEditorState): RawFieldErrors {
    const errors: RawFieldErrors = {};
    const name = state.name.trim();
    if (!name) {
      errors.name = 'Enter a name for this raw material.';
    } else if (name.length > 120) {
      errors.name = 'Keep the name to 120 characters or fewer.';
    }
    if (!RAW_UNIT_OPTIONS.some((option) => option.value === state.unit)) {
      errors.unit = 'Choose g, ml, or pcs.';
    }
    const reorderTrim = state.reorderLevel.trim();
    const reorderNumber = Number(reorderTrim);
    if (reorderTrim === '' || !Number.isInteger(reorderNumber) || reorderNumber < 0) {
      errors.reorderLevel = 'Reorder level must be a whole number of zero or more.';
    }
    const shelfTrim = state.shelfLifeDays.trim();
    if (shelfTrim !== '') {
      const shelfNumber = Number(shelfTrim);
      if (!Number.isInteger(shelfNumber) || shelfNumber < 1 || shelfNumber > 3650) {
        errors.shelfLifeDays = 'Shelf life must be a whole number from 1 to 3650 days, or leave empty for no expiry.';
      }
    }
    if (currentEditor.mode === 'create' && state.initialUnitCost.trim() !== '') {
      const costNumber = Number(state.initialUnitCost.trim());
      if (!Number.isInteger(costNumber) || costNumber < 0) {
        errors.initialUnitCost = 'Initial unit cost must be a whole number of zero or more.';
      }
    }
    return errors;
  }

  async function submitRaw(e: React.FormEvent) {
    e.preventDefault();
    if (!rawEditor || !rawForm) return;
    const errors = validateRawForm(rawForm, rawEditor);
    setRawFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setRawDialogError('Check the highlighted fields and try again.');
      return;
    }
    setRawDialogError(null);
    setRawSaving(true);
    try {
      const reorderLevel = Number(rawForm.reorderLevel.trim());
      const shelfLifeDays = rawForm.shelfLifeDays.trim() === '' ? null : Number(rawForm.shelfLifeDays.trim());
      if (rawEditor.mode === 'create') {
        const initialUnitCost = rawForm.initialUnitCost.trim() === '' ? 0 : Number(rawForm.initialUnitCost.trim());
        const created = await apiFetch<AdminRawMaterial>('/api/admin/ingredients/raw-materials', {
          method: 'POST',
          admin: true,
          body: JSON.stringify({
            name: rawForm.name.trim(),
            unit: rawForm.unit,
            reorderLevel,
            shelfLifeDays,
            initialUnitCost,
          }),
        });
        await loadOverview();
        await refresh();
        refreshAdminNav();
        setRawEditor(null);
        setRawForm(null);
        notify(`Created ${cleanLedgerText(created.name)}. Log a purchase to bring stock in.`);
      } else {
        const updated = await apiFetch<AdminRawMaterial>(
          `/api/admin/ingredients/raw-materials/${encodeURIComponent(rawEditor.raw.id)}`,
          {
            method: 'PATCH',
            admin: true,
            body: JSON.stringify({
              name: rawForm.name.trim(),
              unit: rawForm.unit,
              reorderLevel,
              shelfLifeDays,
            }),
          }
        );
        await loadOverview();
        await refresh();
        refreshAdminNav();
        setRawEditor(null);
        setRawForm(null);
        notify(`Saved ${cleanLedgerText(updated.name)}. Shelf life changes apply to future purchase lots only.`);
      }
    } catch (err) {
      setRawDialogError(getErrorMessage(err, 'Unable to save this raw material. Please try again.'));
    } finally {
      setRawSaving(false);
    }
  }

  function openRawDelete(raw: AdminRawMaterial) {
    setRawDeleteTarget(raw);
    setRawDeleteError(null);
  }

  function closeRawDelete() {
    if (rawDeleting) return;
    setRawDeleteTarget(null);
    setRawDeleteError(null);
  }

  async function confirmRawDelete() {
    if (!rawDeleteTarget) return;
    setRawDeleting(true);
    setRawDeleteError(null);
    try {
      await apiFetch(`/api/admin/ingredients/raw-materials/${encodeURIComponent(rawDeleteTarget.id)}`, {
        method: 'DELETE',
        admin: true,
      });
      const removedName = cleanLedgerText(rawDeleteTarget.name);
      await loadOverview();
      await refresh();
      refreshAdminNav();
      setRawDeleteTarget(null);
      notify(`Deleted ${removedName}.`);
    } catch (err) {
      setRawDeleteError(getErrorMessage(err, 'Unable to delete this raw material. Please try again.'));
    } finally {
      setRawDeleting(false);
    }
  }

  function openPurchase() {
    const first = raws[0];
    setPurchaseForm({
      rawMaterialId: first?.id ?? '',
      supplier: '',
      qtyPurchased: '',
      totalCostIdr: '',
      expiryDate: '',
      note: '',
    });
    setPurchaseFieldErrors({});
    setPurchaseDialogError(null);
    setPurchaseOpen(true);
  }

  function closePurchase() {
    if (purchaseSaving) return;
    setPurchaseOpen(false);
    setPurchaseForm(null);
    setPurchaseFieldErrors({});
    setPurchaseDialogError(null);
  }

  function clearPurchaseFieldError(field: PurchaseField) {
    setPurchaseFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validatePurchase(state: PurchaseFormState): PurchaseFieldErrors {
    const errors: PurchaseFieldErrors = {};
    if (!state.rawMaterialId) errors.rawMaterialId = 'Choose a raw material.';
    if (!state.supplier.trim()) errors.supplier = 'Enter the supplier name.';
    const qtyTrim = state.qtyPurchased.trim();
    const qtyNumber = Number(qtyTrim);
    if (qtyTrim === '' || !Number.isInteger(qtyNumber) || qtyNumber <= 0) {
      errors.qtyPurchased = 'Enter a quantity greater than zero.';
    }
    const totalTrim = state.totalCostIdr.trim();
    const totalNumber = Number(totalTrim);
    if (totalTrim === '' || !Number.isInteger(totalNumber) || totalNumber <= 0) {
      errors.totalCostIdr = 'Enter the invoice total in rupiah greater than zero.';
    }
    return errors;
  }

  async function submitPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!purchaseForm) return;
    const errors = validatePurchase(purchaseForm);
    setPurchaseFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setPurchaseDialogError('Check the highlighted fields and try again.');
      return;
    }
    setPurchaseDialogError(null);
    setPurchaseSaving(true);
    try {
      const rawName = cleanLedgerText(raws.find((raw) => raw.id === purchaseForm.rawMaterialId)?.name ?? 'Raw material');
      const res = await apiFetch<{
        newWeightedAvgCost: number;
        unitCostIdr: number;
        newStockQty: number;
        expiryDate: string | null;
      }>('/api/admin/inventory/raw-materials/purchase', {
        method: 'POST',
        admin: true,
        body: JSON.stringify({
          rawMaterialId: purchaseForm.rawMaterialId,
          supplier: purchaseForm.supplier.trim(),
          qtyPurchased: Number(purchaseForm.qtyPurchased.trim()),
          totalCostIdr: Number(purchaseForm.totalCostIdr.trim()),
          expiryDate: purchaseForm.expiryDate.trim() || undefined,
          note: purchaseForm.note.trim(),
        }),
      });
      await loadOverview();
      await refresh();
      refreshAdminNav();
      setPurchaseOpen(false);
      setPurchaseForm(null);
      notify(
        `Purchase logged for ${rawName}. Stock is now ${res.newStockQty.toLocaleString('id-ID')} and the weighted average cost is ${formatRp(res.newWeightedAvgCost)} per unit.`
      );
    } catch (err) {
      setPurchaseDialogError(getErrorMessage(err, 'Unable to save this purchase. Please try again.'));
    } finally {
      setPurchaseSaving(false);
    }
  }

  const compactSecondary = `px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;
  const compactPrimary = `px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;
  const quietIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] transition-colors shrink-0 cursor-pointer ${FOCUS_RING}`;
  const quietLink = `text-sm font-medium text-[#2F140D] underline decoration-[#9E6E24] underline-offset-4 hover:decoration-[#2F140D] transition-colors rounded-[6px] min-h-[44px] px-1 inline-flex items-center ${FOCUS_RING}`;

  const tabOptions: Array<{ value: IngredientsTab; label: React.ReactNode }> = [
    {
      value: 'flavours',
      label: (
        <span className="inline-flex items-baseline gap-1.5">
          Flavour Profiles
          {overview ? (
            <span className="text-xs font-normal tabular-price opacity-80">{overview.flavourProfiles.length}</span>
          ) : null}
        </span>
      ),
    },
    {
      value: 'raw',
      label: (
        <span className="inline-flex items-baseline gap-1.5">
          Raw Materials
          {overview ? (
            <span className="text-xs font-normal tabular-price opacity-80">{overview.rawMaterials.length}</span>
          ) : null}
        </span>
      ),
    },
    {
      value: 'recipes',
      label: (
        <span className="inline-flex items-baseline gap-1.5">
          Recipes
          {overview ? (
            <span className="text-xs font-normal tabular-price opacity-80">{overview.skus.length}</span>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Ingredients"
        description="Manage flavour profiles for the storefront guide and allergen labels, raw material stock, costs and purchases, plus the kitchen recipes that drive production consumption and costing."
        actions={
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
            aria-label="Export flavour profiles JSON"
            title="Export JSON"
            className={quietIconButton}
          >
            <Download className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        }
      />

      {loadError && overview && (
        <AlertStrip
          actions={
            <button type="button" onClick={() => void loadOverview()} className={quietLink}>
              Try Again
            </button>
          }
        >
          {loadError} Showing the last loaded ingredients overview.
        </AlertStrip>
      )}
      {error && <AlertStrip>{error}</AlertStrip>}
      {banner && <AlertStrip tone="success">{banner}</AlertStrip>}

      <section aria-label="Ingredients workspace" className={`${PANEL} overflow-hidden`}>
        <div className="px-4 sm:px-5 pt-2">
          <UnderlineTabs
            label="Ingredients sections"
            value={activeTab}
            panelId="ingredients-panel"
            onChange={setActiveTab}
            options={tabOptions}
          />
        </div>

        <div
          id="ingredients-panel"
          role="tabpanel"
          aria-label={
            activeTab === 'flavours'
              ? 'Flavour Profiles'
              : activeTab === 'raw'
                ? 'Raw Materials'
                : 'Recipes'
          }
        >
          {!overview ? (
            loading ? (
              <div className="py-20 text-center">
                <p role="status" className="text-sm text-[#5C4640]">
                  Loading ingredients
                </p>
              </div>
            ) : (
              <div className="py-16 px-4 max-w-xl mx-auto text-center space-y-4">
                <AlertStrip>{loadError ?? 'Unable to load ingredients. Please try again.'}</AlertStrip>
                <button type="button" onClick={() => void loadOverview()} className={compactPrimary}>
                  Try Again
                </button>
              </div>
            )
          ) : activeTab === 'flavours' ? (
            <>
              <div className="px-4 sm:px-5 pt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="w-full sm:w-72">
                    <label htmlFor="ingredients-search" className={FIELD_LABEL}>
                      Search flavour profiles
                    </label>
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="ingredients-search"
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Name or ingredient"
                        className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                      />
                    </div>
                  </div>
                  <div className="w-full sm:w-52">
                    <label htmlFor="ingredients-category-filter" className={FIELD_LABEL}>
                      Category
                    </label>
                    <AdminSelect
                      id="ingredients-category-filter"
                      value={categoryFilter}
                      onValueChange={(value) => setCategoryFilter(value as CategoryFilter)}
                      options={CATEGORY_FILTER_OPTIONS}
                    />
                  </div>
                </div>
                <button type="button" onClick={openCreate} className={compactPrimary}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  New Flavour
                </button>
              </div>

              <div className="px-4 sm:px-5 pt-3 pb-1 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#5C4640]">
                <span>
                  Showing <span className="tabular-price">{filteredProfiles.length}</span> of{' '}
                  <span className="tabular-price">{profiles.length}</span> flavour profiles
                </span>
                <span>Saving updates linked SKU allergen flags and the live storefront.</span>
              </div>

              {profiles.length === 0 ? (
                <div className="py-16 px-4 text-center border-t border-[#E6DDD6] mt-3">
                  <h2 className="text-[#2F140D]">No flavour profiles yet</h2>
                  <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                    Create a flavour profile to publish it on the storefront Flavour Guide and detail pages.
                  </p>
                  <button type="button" onClick={openCreate} className={`mt-5 ${compactPrimary}`}>
                    New Flavour
                  </button>
                </div>
              ) : filteredProfiles.length === 0 ? (
                <div className="py-16 px-4 text-center border-t border-[#E6DDD6] mt-3">
                  <h2 className="text-[#2F140D]">No flavours match</h2>
                  <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                    {trimmedQuery
                      ? `No flavour profiles match "${trimmedQuery}". Adjust the search or category filter.`
                      : 'No flavour profiles in this category. Choose another category to see more.'}
                  </p>
                  {hasActiveFilter && (
                    <button type="button" onClick={clearFilters} className={`mt-5 ${compactSecondary}`}>
                      Clear search and filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="hidden lg:block mt-3 border-t border-[#E6DDD6] overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <caption className="sr-only">
                        Flavour profiles with category, linked SKU, dietary flags, and sort order
                      </caption>
                      <thead>
                        <tr className="border-b border-[#E6DDD6] bg-[#FBF8F5]">
                          <th scope="col" className="py-3 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Flavour profile
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Category
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Linked SKU
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Dietary flags
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Sort order
                          </th>
                          <th scope="col" className="py-3 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6DDD6]">
                        {filteredProfiles.map((profile) => {
                          const sku = profile.skuId ? skuMap.get(profile.skuId) : undefined;
                          const activeFlags = FLAG_OPTIONS.filter((option) => profile.flags[option.key]).map(
                            (option) => option.label
                          );
                          return (
                            <tr key={profile.key} className="hover:bg-[#F5EFEA]/50 transition-colors">
                              <th scope="row" className="py-3.5 pl-5 pr-3 align-middle font-normal max-w-[320px]">
                                <div className="font-medium text-[#2F140D] break-words">
                                  {cleanLedgerText(profile.name)}
                                </div>
                                <div className="text-xs text-[#5C4640] mt-0.5 break-all">{profile.key}</div>
                                {profile.desc ? (
                                  <div className="text-xs text-[#5C4640] mt-1 max-w-[52ch]">
                                    {cleanLedgerText(profile.desc)}
                                  </div>
                                ) : null}
                                {profile.keyIngredients.length > 0 ? (
                                  <div className="text-xs text-[#5C4640] mt-1 max-w-[52ch]">
                                    <span className="font-medium text-[#2F140D]">Key ingredients:</span>{' '}
                                    {profile.keyIngredients.map((label) => cleanLedgerText(label)).join(', ')}
                                  </div>
                                ) : null}
                              </th>
                              <td className="py-3.5 px-3 align-middle text-[#2F140D] whitespace-nowrap">
                                {CATEGORY_LABELS[profile.category]}
                              </td>
                              <td className="py-3.5 px-3 align-middle max-w-[220px]">
                                <div className="text-[#2F140D] break-words">
                                  {profile.skuId ? cleanLedgerText(sku?.name ?? profile.skuId) : 'Not linked'}
                                </div>
                                {profile.skuId && sku ? (
                                  <div className="text-xs text-[#6E5851] mt-0.5 break-all">{sku.id}</div>
                                ) : null}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-[#2F140D] max-w-[220px]">
                                {activeFlags.length > 0 ? (
                                  <span className="break-words">{activeFlags.join(', ')}</span>
                                ) : (
                                  <span className="text-[#5C4640]">None declared</span>
                                )}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#5C4640] whitespace-nowrap">
                                {profile.sortOrder}
                              </td>
                              <td className="py-3.5 pl-3 pr-5 align-middle">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEdit(profile)}
                                    aria-label={`Edit ${cleanLedgerText(profile.name)}`}
                                    title="Edit"
                                    className={quietIconButton}
                                  >
                                    <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDelete(profile)}
                                    aria-label={`Delete ${cleanLedgerText(profile.name)}`}
                                    title="Delete"
                                    className={quietIconButton}
                                  >
                                    <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul
                    aria-label="Flavour profiles"
                    className="lg:hidden mt-3 border-t border-[#E6DDD6] divide-y divide-[#E6DDD6]"
                  >
                    {filteredProfiles.map((profile) => {
                      const sku = profile.skuId ? skuMap.get(profile.skuId) : undefined;
                      const activeFlags = FLAG_OPTIONS.filter((option) => profile.flags[option.key]).map(
                        (option) => option.label
                      );
                      return (
                        <li key={profile.key} className="px-4 sm:px-5 py-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[15px] font-medium text-[#2F140D] break-words">
                                {cleanLedgerText(profile.name)}
                              </p>
                              <p className="text-xs text-[#5C4640] mt-0.5 break-all">{profile.key}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEdit(profile)}
                                aria-label={`Edit ${cleanLedgerText(profile.name)}`}
                                title="Edit"
                                className={quietIconButton}
                              >
                                <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openDelete(profile)}
                                aria-label={`Delete ${cleanLedgerText(profile.name)}`}
                                title="Delete"
                                className={quietIconButton}
                              >
                                <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {profile.desc ? (
                            <p className="text-sm text-[#5C4640] break-words">{cleanLedgerText(profile.desc)}</p>
                          ) : null}

                          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                            <div>
                              <dt className="font-medium text-[#5C4640]">Category</dt>
                              <dd className="text-[#2F140D] mt-0.5">{CATEGORY_LABELS[profile.category]}</dd>
                            </div>
                            <div>
                              <dt className="font-medium text-[#5C4640]">Sort order</dt>
                              <dd className="text-[#2F140D] mt-0.5 tabular-price">{profile.sortOrder}</dd>
                            </div>
                            <div className="col-span-2">
                              <dt className="font-medium text-[#5C4640]">Linked SKU</dt>
                              <dd className="text-[#2F140D] mt-0.5 break-words">
                                {profile.skuId ? cleanLedgerText(sku?.name ?? profile.skuId) : 'Not linked'}
                              </dd>
                            </div>
                            <div className="col-span-2">
                              <dt className="font-medium text-[#5C4640]">Dietary flags</dt>
                              <dd className="text-[#2F140D] mt-0.5 break-words">
                                {activeFlags.length > 0 ? activeFlags.join(', ') : 'None declared'}
                              </dd>
                            </div>
                            {profile.keyIngredients.length > 0 ? (
                              <div className="col-span-2">
                                <dt className="font-medium text-[#5C4640]">Key ingredients</dt>
                                <dd className="text-[#2F140D] mt-0.5 break-words">
                                  {profile.keyIngredients.map((label) => cleanLedgerText(label)).join(', ')}
                                </dd>
                              </div>
                            ) : null}
                          </dl>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          ) : activeTab === 'raw' ? (
            <>
              <div className="px-4 sm:px-5 pt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="w-full sm:w-72">
                    <label htmlFor="raw-search" className={FIELD_LABEL}>
                      Search raw materials
                    </label>
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="raw-search"
                        type="search"
                        value={rawQuery}
                        onChange={(e) => setRawQuery(e.target.value)}
                        placeholder="Name or identifier"
                        className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                      />
                    </div>
                  </div>
                  <div className="w-full sm:w-52">
                    <label htmlFor="raw-status-filter" className={FIELD_LABEL}>
                      Stock status
                    </label>
                    <AdminSelect
                      id="raw-status-filter"
                      value={rawStatusFilter}
                      onValueChange={(value) => setRawStatusFilter(value as RawStatusFilter)}
                      options={RAW_STATUS_FILTER_OPTIONS}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openPurchase}
                    disabled={raws.length === 0}
                    className={compactSecondary}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Log Purchase
                  </button>
                  <button type="button" onClick={openRawCreate} className={compactPrimary}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    New Raw Material
                  </button>
                </div>
              </div>

              <div className="px-4 sm:px-5 pt-3 pb-1 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#5C4640]">
                <span>
                  Showing <span className="tabular-price">{filteredRaws.length}</span> of{' '}
                  <span className="tabular-price">{raws.length}</span> raw materials
                </span>
                <span>
                  <span className="tabular-price">{lowStockRawCount}</span>{' '}
                  {lowStockRawCount === 1 ? 'item needs' : 'items need'} reordering
                </span>
                <span>Costs are shown in whole rupiah per unit.</span>
              </div>

              {raws.length === 0 ? (
                <div className="py-16 px-4 text-center border-t border-[#E6DDD6] mt-3">
                  <h2 className="text-[#2F140D]">No raw materials yet</h2>
                  <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                    Add a raw material to track its stock, reorder level, shelf life, and purchase costs.
                  </p>
                  <button type="button" onClick={openRawCreate} className={`mt-5 ${compactPrimary}`}>
                    New Raw Material
                  </button>
                </div>
              ) : filteredRaws.length === 0 ? (
                <div className="py-16 px-4 text-center border-t border-[#E6DDD6] mt-3">
                  <h2 className="text-[#2F140D]">No raw materials match</h2>
                  <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                    {trimmedRawQuery
                      ? `No raw materials match "${trimmedRawQuery}". Adjust the search or status filter.`
                      : 'No raw materials with this stock status. Choose another status to see more.'}
                  </p>
                  {hasRawFilter && (
                    <button type="button" onClick={clearRawFilters} className={`mt-5 ${compactSecondary}`}>
                      Clear search and filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="hidden lg:block mt-3 border-t border-[#E6DDD6] overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <caption className="sr-only">
                        Raw materials with stock, reorder level, shelf life, and costs
                      </caption>
                      <thead>
                        <tr className="border-b border-[#E6DDD6] bg-[#FBF8F5]">
                          <th scope="col" className="py-3 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Raw material
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Status
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Stock
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Reorder level
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                            Shelf life
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Weighted avg cost
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Last unit cost
                          </th>
                          <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            Price change
                          </th>
                          <th scope="col" className="py-3 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6DDD6]">
                        {filteredRaws.map(({ raw, state }) => {
                          const deltaClass =
                            raw.prevUnitCost <= 0 || raw.priceDeltaPct === 0
                              ? 'text-[#5C4640]'
                              : raw.priceDeltaPct > 0
                                ? 'text-[#8A2B36]'
                                : 'text-[#356343]';
                          return (
                            <tr key={raw.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                              <th scope="row" className="py-3.5 pl-5 pr-3 align-middle font-normal max-w-[240px]">
                                <div className="font-medium text-[#2F140D] break-words">
                                  {cleanLedgerText(raw.name)}
                                </div>
                                <div className="text-xs text-[#5C4640] mt-0.5 break-all">{raw.id}</div>
                              </th>
                              <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                                <span className="inline-flex items-center gap-2 text-sm text-[#2F140D]">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${state.dot}`}
                                    aria-hidden="true"
                                  />
                                  <span>{state.label}</span>
                                </span>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#2F140D] whitespace-nowrap">
                                {raw.stockQty.toLocaleString('id-ID')} {raw.unit}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#5C4640] whitespace-nowrap">
                                {raw.reorderLevel.toLocaleString('id-ID')} {raw.unit}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-[#2F140D] whitespace-nowrap">
                                {formatRawShelfLife(raw.shelfLifeDays)}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#2F140D] whitespace-nowrap">
                                {formatRp(raw.weightedAvgCost)}/{raw.unit}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#2F140D] whitespace-nowrap">
                                {formatRp(raw.lastUnitCost)}/{raw.unit}
                              </td>
                              <td
                                className={`py-3.5 px-3 align-middle text-right tabular-price whitespace-nowrap ${deltaClass}`}
                              >
                                {formatPriceDelta(raw)}
                              </td>
                              <td className="py-3.5 pl-3 pr-5 align-middle">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openRawEdit(raw)}
                                    aria-label={`Edit ${cleanLedgerText(raw.name)}`}
                                    title="Edit"
                                    className={quietIconButton}
                                  >
                                    <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openRawDelete(raw)}
                                    aria-label={`Delete ${cleanLedgerText(raw.name)}`}
                                    title="Delete"
                                    className={quietIconButton}
                                  >
                                    <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul
                    aria-label="Raw materials"
                    className="lg:hidden mt-3 border-t border-[#E6DDD6] divide-y divide-[#E6DDD6]"
                  >
                    {filteredRaws.map(({ raw, state }) => {
                      const deltaClass =
                        raw.prevUnitCost <= 0 || raw.priceDeltaPct === 0
                          ? 'text-[#5C4640]'
                          : raw.priceDeltaPct > 0
                            ? 'text-[#8A2B36]'
                            : 'text-[#356343]';
                      return (
                        <li key={raw.id} className="px-4 sm:px-5 py-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[15px] font-medium text-[#2F140D] break-words">
                                {cleanLedgerText(raw.name)}
                              </p>
                              <p className="text-xs text-[#5C4640] mt-0.5 break-all">{raw.id}</p>
                            </div>
                            <span className="inline-flex items-center gap-2 text-sm text-[#2F140D] shrink-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${state.dot}`} aria-hidden="true" />
                              <span>{state.label}</span>
                            </span>
                          </div>

                          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                            <div>
                              <dt className="text-xs text-[#5C4640]">Stock</dt>
                              <dd className="tabular-price text-[#2F140D]">
                                {raw.stockQty.toLocaleString('id-ID')} {raw.unit}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[#5C4640]">Reorder level</dt>
                              <dd className="tabular-price text-[#2F140D]">
                                {raw.reorderLevel.toLocaleString('id-ID')} {raw.unit}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[#5C4640]">Shelf life</dt>
                              <dd className="text-[#2F140D]">{formatRawShelfLife(raw.shelfLifeDays)}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[#5C4640]">Price change</dt>
                              <dd className={`tabular-price ${deltaClass}`}>{formatPriceDelta(raw)}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[#5C4640]">Weighted avg cost</dt>
                              <dd className="tabular-price text-[#2F140D]">
                                {formatRp(raw.weightedAvgCost)}/{raw.unit}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[#5C4640]">Last unit cost</dt>
                              <dd className="tabular-price text-[#2F140D]">
                                {formatRp(raw.lastUnitCost)}/{raw.unit}
                              </dd>
                            </div>
                          </dl>

                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openRawEdit(raw)}
                              aria-label={`Edit ${cleanLedgerText(raw.name)}`}
                              title="Edit"
                              className={quietIconButton}
                            >
                              <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openRawDelete(raw)}
                              aria-label={`Delete ${cleanLedgerText(raw.name)}`}
                              title="Delete"
                              className={quietIconButton}
                            >
                              <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              <section aria-labelledby="recent-purchases-heading" className="border-t border-[#E6DDD6] mt-2">
                <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 id="recent-purchases-heading" className="font-semibold text-[#2F140D]">
                      Recent Purchases
                    </h2>
                    <p className="text-sm text-[#5C4640] mt-0.5">
                      Latest raw material lots, costs, and remaining stock.
                    </p>
                  </div>
                  <span className="text-sm text-[#5C4640] tabular-price shrink-0">
                    {filteredPurchases.length} {filteredPurchases.length === 1 ? 'lot' : 'lots'}
                  </span>
                </div>

                {filteredPurchases.length === 0 ? (
                  <div className="py-10 px-4 text-center border-t border-[#E6DDD6]">
                    <p className="text-sm text-[#5C4640]">
                      {trimmedRawQuery ? 'No purchases match this search.' : 'No purchases recorded yet.'}
                    </p>
                    {hasRawFilter && (
                      <button type="button" onClick={clearRawFilters} className={`mt-3 ${quietLink}`}>
                        Clear search and filters
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="hidden xl:block border-t border-[#E6DDD6] overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <caption className="sr-only">Recent raw material purchases</caption>
                        <thead>
                          <tr className="border-b border-[#E6DDD6]">
                            <th scope="col" className="py-3 pl-5 pr-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                              Date
                            </th>
                            <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] whitespace-nowrap">
                              Raw material
                            </th>
                            <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                              Received
                            </th>
                            <th scope="col" className="py-3 px-3 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                              Unit cost
                            </th>
                            <th scope="col" className="py-3 pl-3 pr-5 text-[13px] font-medium text-[#5C4640] text-right whitespace-nowrap">
                              Total
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6DDD6]">
                          {filteredPurchases.map((purchase) => (
                            <tr key={purchase.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                              <td className="py-3.5 pl-5 pr-3 align-middle">
                                <div className="tabular-price text-[#2F140D] whitespace-nowrap">
                                  {formatShortDate(purchase.createdAt)}
                                </div>
                                <div className="text-xs text-[#5C4640] mt-0.5 tabular-price whitespace-nowrap">
                                  {purchase.expiryDate
                                    ? `Expires ${formatShortDate(purchase.expiryDate)}`
                                    : 'No expiry'}
                                </div>
                              </td>
                              <th scope="row" className="py-3.5 px-3 align-middle font-normal max-w-[280px]">
                                <div className="font-medium text-[#2F140D] break-words">
                                  {cleanLedgerText(purchase.rawMaterialName)}
                                </div>
                                <div className="text-xs text-[#5C4640] mt-0.5 break-words">
                                  {cleanLedgerText(purchase.supplier)}
                                </div>
                                {purchase.note ? (
                                  <div className="text-xs text-[#5C4640] mt-0.5 break-words">
                                    {cleanLedgerText(purchase.note)}
                                  </div>
                                ) : null}
                              </th>
                              <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                                <div className="tabular-price font-medium text-[#2F140D]">
                                  {purchase.qtyPurchased.toLocaleString('id-ID')} {purchase.unit}
                                </div>
                                <div className="text-xs text-[#5C4640] mt-0.5 tabular-price">
                                  {purchase.remainingQty.toLocaleString('id-ID')} remaining
                                </div>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right tabular-price text-[#5C4640] whitespace-nowrap">
                                {formatRp(purchase.unitCostIdr)}/{purchase.unit}
                              </td>
                              <td className="py-3.5 pl-3 pr-5 align-middle text-right tabular-price font-medium text-[#2F140D] whitespace-nowrap">
                                {formatRp(purchase.totalCostIdr)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <ul className="xl:hidden border-t border-[#E6DDD6] divide-y divide-[#E6DDD6]">
                      {filteredPurchases.map((purchase) => (
                        <li key={purchase.id} className="p-4 sm:p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-[#2F140D] break-words">
                                {cleanLedgerText(purchase.rawMaterialName)}
                              </p>
                              <p className="text-xs text-[#5C4640] mt-0.5 break-words">
                                {cleanLedgerText(purchase.supplier)}
                              </p>
                            </div>
                            <span className="text-sm font-semibold text-[#2F140D] tabular-price whitespace-nowrap">
                              {formatRp(purchase.totalCostIdr)}
                            </span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5C4640] tabular-price">
                            <span className="text-[#2F140D] font-medium">
                              {purchase.qtyPurchased.toLocaleString('id-ID')} {purchase.unit} received
                            </span>
                            <span>{purchase.remainingQty.toLocaleString('id-ID')} remaining</span>
                            <span>
                              {formatRp(purchase.unitCostIdr)}/{purchase.unit}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-[#5C4640] tabular-price flex flex-wrap gap-x-3 gap-y-1">
                            <span>{formatShortDate(purchase.createdAt)}</span>
                            <span>
                              {purchase.expiryDate
                                ? `Expires ${formatShortDate(purchase.expiryDate)}`
                                : 'No expiry'}
                            </span>
                          </p>
                          {purchase.note ? (
                            <p className="mt-1.5 text-xs text-[#5C4640] break-words">
                              {cleanLedgerText(purchase.note)}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            </>
          ) : (
            <AdminIngredientsRecipesTab
              skus={overview?.skus ?? []}
              rawMaterials={overview?.rawMaterials ?? []}
              recipesBySku={overview?.recipesBySku ?? {}}
              loading={loading && !overview}
              loadError={!overview ? loadError : null}
              onRetry={() => void loadOverview()}
              onSaved={async (message) => {
                await loadOverview();
                notify(message);
              }}
            />
          )}
        </div>
      </section>

      <Dialog
        open={editor !== null}
        onClose={closeEditor}
        label={editor?.mode === 'edit' ? 'Edit flavour profile' : 'Create flavour profile'}
        maxWidthClass="max-w-2xl"
      >
        {editor && form ? (
          <form onSubmit={submitProfile} noValidate>
            <DialogHeader
              title={editor.mode === 'create' ? 'New Flavour Profile' : 'Edit Flavour Profile'}
              description={
                editor.mode === 'create'
                  ? 'Create a customer-facing flavour profile and choose which SKU its allergen flags follow.'
                  : `Update how ${cleanLedgerText(editor.profile.name)} appears on the storefront.`
              }
              onClose={closeEditor}
              closeDisabled={saving}
            />
            <div className="px-5 sm:px-6 py-5 space-y-5">
              {dialogError && <AlertStrip>{dialogError}</AlertStrip>}

              {editor.mode === 'create' ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="profile-category" className={FIELD_LABEL}>
                      Category
                    </label>
                    <AdminSelect
                      id="profile-category"
                      value={form.category}
                      onValueChange={(value) => {
                        setForm((prev) => (prev ? { ...prev, category: value as FlavourCategory } : prev));
                        clearFieldError('id');
                      }}
                      options={CATEGORY_OPTIONS}
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-id" className={FIELD_LABEL}>
                      Identifier
                    </label>
                    <input
                      id="profile-id"
                      type="text"
                      value={form.id}
                      onChange={(e) => {
                        const value = e.target.value;
                        setForm((prev) => (prev ? { ...prev, id: value } : prev));
                        clearFieldError('id');
                      }}
                      aria-invalid={Boolean(fieldErrors.id)}
                      aria-describedby={fieldErrors.id ? 'profile-id-error' : 'profile-id-help'}
                      placeholder="seasonal-mango"
                      className={ADMIN_INPUT}
                    />
                    {fieldErrors.id ? (
                      <p id="profile-id-error" className={FIELD_ERROR}>
                        {fieldErrors.id}
                      </p>
                    ) : (
                      <p id="profile-id-help" className={FIELD_HELPER}>
                        Lowercase letters, digits, and hyphens only. The key will be {form.category}:{form.id.trim() || 'identifier'}.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-[6px] bg-[#F5EFEA] px-3.5 py-3 text-sm text-[#5C4640] space-y-1">
                  <div>
                    Category: <span className="font-medium text-[#2F140D]">{CATEGORY_LABELS[form.category]}</span>
                  </div>
                  <div className="break-all">
                    Identifier: <span className="font-medium text-[#2F140D]">{editor.profile.key}</span>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                <div>
                  <label htmlFor="profile-name" className={FIELD_LABEL}>
                    Display name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => {
                      const value = e.target.value;
                      setForm((prev) => (prev ? { ...prev, name: value } : prev));
                      clearFieldError('name');
                    }}
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={fieldErrors.name ? 'profile-name-error' : undefined}
                    placeholder="Seasonal Mango"
                    className={ADMIN_INPUT}
                  />
                  {fieldErrors.name && (
                    <p id="profile-name-error" className={FIELD_ERROR}>
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="profile-sort-order" className={FIELD_LABEL}>
                    Sort order
                  </label>
                  <input
                    id="profile-sort-order"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={form.sortOrder}
                    onChange={(e) => {
                      const value = e.target.value;
                      setForm((prev) => (prev ? { ...prev, sortOrder: value } : prev));
                      clearFieldError('sortOrder');
                    }}
                    aria-invalid={Boolean(fieldErrors.sortOrder)}
                    aria-describedby={fieldErrors.sortOrder ? 'profile-sort-order-error' : 'profile-sort-order-help'}
                    className={`${ADMIN_INPUT} tabular-price`}
                  />
                  {fieldErrors.sortOrder ? (
                    <p id="profile-sort-order-error" className={FIELD_ERROR}>
                      {fieldErrors.sortOrder}
                    </p>
                  ) : (
                    <p id="profile-sort-order-help" className={FIELD_HELPER}>
                      Lower numbers appear first.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="profile-sku" className={FIELD_LABEL}>
                  Linked SKU
                </label>
                {(() => {
                  const skuErrorId = fieldErrors.skuId ? 'profile-sku-error' : 'profile-sku-help';
                  return (
                    <>
                      <AdminSelect
                        id="profile-sku"
                        value={form.skuId}
                        onValueChange={(value) => {
                          setForm((prev) => (prev ? { ...prev, skuId: value } : prev));
                          clearFieldError('skuId');
                        }}
                        options={skuOptions}
                        ariaInvalid={Boolean(fieldErrors.skuId)}
                        ariaDescribedBy={skuErrorId}
                      />
                      {fieldErrors.skuId ? (
                        <p id={skuErrorId} className={FIELD_ERROR}>
                          {fieldErrors.skuId}
                        </p>
                      ) : (
                        <p id={skuErrorId} className={FIELD_HELPER}>
                          Optional. The linked SKU's nuts and alcohol flags follow all profiles linked to it.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>

              <div>
                <label htmlFor="profile-desc" className={FIELD_LABEL}>
                  Description
                </label>
                <textarea
                  id="profile-desc"
                  rows={3}
                  value={form.desc}
                  onChange={(e) => {
                    const value = e.target.value;
                    setForm((prev) => (prev ? { ...prev, desc: value } : prev));
                    clearFieldError('desc');
                  }}
                  aria-invalid={Boolean(fieldErrors.desc)}
                  aria-describedby={fieldErrors.desc ? 'profile-desc-error' : 'profile-desc-help'}
                  placeholder="Describe the filling, shell, and finish customers will taste."
                  className={`${ADMIN_INPUT} resize-y`}
                />
                {fieldErrors.desc ? (
                  <p id="profile-desc-error" className={FIELD_ERROR}>
                    {fieldErrors.desc}
                  </p>
                ) : (
                  <p id="profile-desc-help" className={FIELD_HELPER}>
                    Shown on the Flavour Guide and flavour detail pages. Up to 1000 characters.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="profile-key-ingredients" className={FIELD_LABEL}>
                  Key ingredients
                </label>
                <input
                  id="profile-key-ingredients"
                  type="text"
                  value={form.keyIngredientsText}
                  onChange={(e) => {
                    const value = e.target.value;
                    setForm((prev) => (prev ? { ...prev, keyIngredientsText: value } : prev));
                    clearFieldError('keyIngredients');
                  }}
                  aria-invalid={Boolean(fieldErrors.keyIngredients)}
                  aria-describedby={
                    fieldErrors.keyIngredients ? 'profile-key-ingredients-error' : 'profile-key-ingredients-help'
                  }
                  placeholder="Roasted pistachio, White chocolate, Cocoa butter"
                  className={ADMIN_INPUT}
                />
                {fieldErrors.keyIngredients ? (
                  <p id="profile-key-ingredients-error" className={FIELD_ERROR}>
                    {fieldErrors.keyIngredients}
                  </p>
                ) : (
                  <p id="profile-key-ingredients-help" className={FIELD_HELPER}>
                    Separate each ingredient label with a comma.
                  </p>
                )}
              </div>

              <fieldset>
                <legend className={FIELD_LABEL}>Dietary flags</legend>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                  {FLAG_OPTIONS.map((option) => (
                    <label
                      key={option.key}
                      className="inline-flex items-center gap-2.5 min-h-[44px] text-sm text-[#2F140D] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={form.flags[option.key]}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setForm((prev) =>
                            prev
                              ? { ...prev, flags: { ...prev.flags, [option.key]: checked } }
                              : prev
                          );
                        }}
                        className={`h-5 w-5 shrink-0 rounded-[4px] border-[#9B867B] accent-[#2F140D] cursor-pointer ${FOCUS_RING}`}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
                <p className={FIELD_HELPER}>
                  Saving recalculates the linked SKU's nuts and alcohol flags across every profile linked to that SKU.
                </p>
              </fieldset>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={compactPrimary}>
                {saving ? 'Saving...' : editor.mode === 'create' ? 'Create Flavour' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={closeDelete}
        label="Delete flavour profile"
        maxWidthClass="max-w-md"
      >
        {deleteTarget ? (
          <div>
            <DialogHeader
              title="Delete Flavour Profile"
              description={`Remove ${cleanLedgerText(deleteTarget.name)} from the storefront.`}
              onClose={closeDelete}
              closeDisabled={deleting}
            />
            <div className="px-5 sm:px-6 py-5 space-y-4">
              {deleteError && <AlertStrip>{deleteError}</AlertStrip>}
              <p className="text-sm text-[#2F140D]">
                This removes the flavour card and detail page entry. Deleting a flavour profile does not delete its
                finished SKU.
              </p>
              <p className="text-sm text-[#5C4640]">
                {deleteTarget.skuId
                  ? `${cleanLedgerText(skuMap.get(deleteTarget.skuId)?.name ?? deleteTarget.skuId)} stays in inventory, and its nuts and alcohol flags are recalculated from any remaining linked profiles.`
                  : 'This profile is not linked to a SKU, so no SKU allergen flags change.'}
              </p>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeDelete}
                disabled={deleting}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className={compactPrimary}
              >
                {deleting ? 'Deleting...' : 'Delete Flavour'}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={rawEditor !== null}
        onClose={closeRawEditor}
        label={rawEditor?.mode === 'edit' ? 'Edit raw material' : 'Create raw material'}
        maxWidthClass="max-w-2xl"
      >
        {rawEditor && rawForm ? (
          <form onSubmit={submitRaw} noValidate>
            <DialogHeader
              title={rawEditor.mode === 'create' ? 'New Raw Material' : 'Edit Raw Material'}
              description={
                rawEditor.mode === 'create'
                  ? 'Add a raw material so its stock, shelf life, and purchase costs can be tracked.'
                  : `Update ${cleanLedgerText(rawEditor.raw.name)} and its reorder and shelf life settings.`
              }
              onClose={closeRawEditor}
              closeDisabled={rawSaving}
            />
            <div className="px-5 sm:px-6 py-5 space-y-5">
              {rawDialogError && <AlertStrip>{rawDialogError}</AlertStrip>}

              {rawEditor.mode === 'edit' ? (
                <div className="rounded-[6px] bg-[#F5EFEA] px-3.5 py-3 text-sm text-[#5C4640] space-y-1">
                  <div className="break-all">
                    Identifier: <span className="font-medium text-[#2F140D]">{rawEditor.raw.id}</span>
                  </div>
                  <div className="tabular-price">
                    Stock:{' '}
                    <span className="font-medium text-[#2F140D]">
                      {rawEditor.raw.stockQty.toLocaleString('id-ID')} {rawEditor.raw.unit}
                    </span>
                  </div>
                  <div className="tabular-price">
                    Weighted avg cost:{' '}
                    <span className="font-medium text-[#2F140D]">
                      {formatRp(rawEditor.raw.weightedAvgCost)}/{rawEditor.raw.unit}
                    </span>
                  </div>
                  <p className="text-xs pt-1">
                    Changing shelf life only affects future purchase lots. Existing lot expiry dates and stock stay
                    unchanged.
                  </p>
                </div>
              ) : null}

              <div>
                <label htmlFor="raw-name" className={FIELD_LABEL}>
                  Name
                </label>
                <input
                  id="raw-name"
                  type="text"
                  value={rawForm.name}
                  onChange={(e) => {
                    const value = e.target.value;
                    setRawForm((prev) => (prev ? { ...prev, name: value } : prev));
                    clearRawFieldError('name');
                  }}
                  aria-invalid={Boolean(rawFieldErrors.name)}
                  aria-describedby={rawFieldErrors.name ? 'raw-name-error' : undefined}
                  placeholder="Dark Couverture 70%"
                  className={ADMIN_INPUT}
                />
                {rawFieldErrors.name && (
                  <p id="raw-name-error" className={FIELD_ERROR}>
                    {rawFieldErrors.name}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="raw-unit" className={FIELD_LABEL}>
                    Unit
                  </label>
                  <AdminSelect
                    id="raw-unit"
                    value={rawForm.unit}
                    onValueChange={(value) => {
                      setRawForm((prev) => (prev ? { ...prev, unit: value as RawUnit } : prev));
                      clearRawFieldError('unit');
                    }}
                    options={RAW_UNIT_OPTIONS}
                    ariaInvalid={Boolean(rawFieldErrors.unit)}
                    ariaDescribedBy={rawFieldErrors.unit ? 'raw-unit-error' : undefined}
                  />
                  {rawFieldErrors.unit && (
                    <p id="raw-unit-error" className={FIELD_ERROR}>
                      {rawFieldErrors.unit}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="raw-reorder-level" className={FIELD_LABEL}>
                    Reorder level
                  </label>
                  <input
                    id="raw-reorder-level"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={rawForm.reorderLevel}
                    onChange={(e) => {
                      const value = e.target.value;
                      setRawForm((prev) => (prev ? { ...prev, reorderLevel: value } : prev));
                      clearRawFieldError('reorderLevel');
                    }}
                    aria-invalid={Boolean(rawFieldErrors.reorderLevel)}
                    aria-describedby={rawFieldErrors.reorderLevel ? 'raw-reorder-level-error' : 'raw-reorder-level-help'}
                    className={`${ADMIN_INPUT} tabular-price`}
                  />
                  {rawFieldErrors.reorderLevel ? (
                    <p id="raw-reorder-level-error" className={FIELD_ERROR}>
                      {rawFieldErrors.reorderLevel}
                    </p>
                  ) : (
                    <p id="raw-reorder-level-help" className={FIELD_HELPER}>
                      Stock at or below this level is marked low stock.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="raw-shelf-life" className={FIELD_LABEL}>
                    Shelf life (days)
                  </label>
                  <input
                    id="raw-shelf-life"
                    type="number"
                    min={1}
                    max={3650}
                    step={1}
                    inputMode="numeric"
                    value={rawForm.shelfLifeDays}
                    onChange={(e) => {
                      const value = e.target.value;
                      setRawForm((prev) => (prev ? { ...prev, shelfLifeDays: value } : prev));
                      clearRawFieldError('shelfLifeDays');
                    }}
                    aria-invalid={Boolean(rawFieldErrors.shelfLifeDays)}
                    aria-describedby={rawFieldErrors.shelfLifeDays ? 'raw-shelf-life-error' : 'raw-shelf-life-help'}
                    placeholder="No expiry"
                    className={`${ADMIN_INPUT} tabular-price`}
                  />
                  {rawFieldErrors.shelfLifeDays ? (
                    <p id="raw-shelf-life-error" className={FIELD_ERROR}>
                      {rawFieldErrors.shelfLifeDays}
                    </p>
                  ) : (
                    <p id="raw-shelf-life-help" className={FIELD_HELPER}>
                      Whole days from 1 to 3650. Leave empty for no expiry.
                    </p>
                  )}
                </div>
                {rawEditor.mode === 'create' ? (
                  <div>
                    <label htmlFor="raw-initial-cost" className={FIELD_LABEL}>
                      Initial unit cost (Rp)
                    </label>
                    <input
                      id="raw-initial-cost"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={rawForm.initialUnitCost}
                      onChange={(e) => {
                        const value = e.target.value;
                        setRawForm((prev) => (prev ? { ...prev, initialUnitCost: value } : prev));
                        clearRawFieldError('initialUnitCost');
                      }}
                      aria-invalid={Boolean(rawFieldErrors.initialUnitCost)}
                      aria-describedby={
                        rawFieldErrors.initialUnitCost ? 'raw-initial-cost-error' : 'raw-initial-cost-help'
                      }
                      className={`${ADMIN_INPUT} tabular-price`}
                    />
                    {rawFieldErrors.initialUnitCost ? (
                      <p id="raw-initial-cost-error" className={FIELD_ERROR}>
                        {rawFieldErrors.initialUnitCost}
                      </p>
                    ) : (
                      <p id="raw-initial-cost-help" className={FIELD_HELPER}>
                        Optional. Seeds the weighted average and last unit cost. Stock starts at zero.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeRawEditor}
                disabled={rawSaving}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={rawSaving} className={compactPrimary}>
                {rawSaving ? 'Saving...' : rawEditor.mode === 'create' ? 'Create Raw Material' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={rawDeleteTarget !== null}
        onClose={closeRawDelete}
        label="Delete raw material"
        maxWidthClass="max-w-md"
      >
        {rawDeleteTarget ? (
          <div>
            <DialogHeader
              title="Delete Raw Material"
              description={`Remove ${cleanLedgerText(rawDeleteTarget.name)} from the raw materials list.`}
              onClose={closeRawDelete}
              closeDisabled={rawDeleting}
            />
            <div className="px-5 sm:px-6 py-5 space-y-4">
              {rawDeleteError && <AlertStrip>{rawDeleteError}</AlertStrip>}
              <p className="text-sm text-[#2F140D]">
                A raw material can only be deleted when no recipe line, purchase lot, or stock movement references it.
              </p>
              <p className="text-sm text-[#5C4640]">
                If this item is already in use, the delete is blocked and the message above lists what still points to
                it, so you can keep its history intact.
              </p>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closeRawDelete}
                disabled={rawDeleting}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmRawDelete()}
                disabled={rawDeleting}
                className={compactPrimary}
              >
                {rawDeleting ? 'Deleting...' : 'Delete Raw Material'}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={purchaseOpen}
        onClose={closePurchase}
        label="Log purchase"
        maxWidthClass="max-w-2xl"
      >
        {purchaseForm ? (
          <form onSubmit={submitPurchase} noValidate>
            <DialogHeader
              title="Log Purchase"
              description="Updates stock on hand, weighted average cost, and records the expense in Finance."
              onClose={closePurchase}
              closeDisabled={purchaseSaving}
            />
            <div className="px-5 sm:px-6 py-5 space-y-5">
              {purchaseDialogError && <AlertStrip>{purchaseDialogError}</AlertStrip>}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="purchase-raw" className={FIELD_LABEL}>
                    Raw material
                  </label>
                  <AdminSelect
                    id="purchase-raw"
                    value={purchaseForm.rawMaterialId}
                    onValueChange={(value) => {
                      setPurchaseForm((prev) => (prev ? { ...prev, rawMaterialId: value } : prev));
                      clearPurchaseFieldError('rawMaterialId');
                    }}
                    options={rawPurchaseOptions}
                    placeholder="Choose a raw material"
                    ariaInvalid={Boolean(purchaseFieldErrors.rawMaterialId)}
                    ariaDescribedBy={purchaseFieldErrors.rawMaterialId ? 'purchase-raw-error' : undefined}
                  />
                  {purchaseFieldErrors.rawMaterialId && (
                    <p id="purchase-raw-error" className={FIELD_ERROR}>
                      {purchaseFieldErrors.rawMaterialId}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="purchase-supplier" className={FIELD_LABEL}>
                    Supplier
                  </label>
                  <input
                    id="purchase-supplier"
                    type="text"
                    value={purchaseForm.supplier}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPurchaseForm((prev) => (prev ? { ...prev, supplier: value } : prev));
                      clearPurchaseFieldError('supplier');
                    }}
                    aria-invalid={Boolean(purchaseFieldErrors.supplier)}
                    aria-describedby={purchaseFieldErrors.supplier ? 'purchase-supplier-error' : undefined}
                    placeholder="Supplier or distributor"
                    className={ADMIN_INPUT}
                  />
                  {purchaseFieldErrors.supplier && (
                    <p id="purchase-supplier-error" className={FIELD_ERROR}>
                      {purchaseFieldErrors.supplier}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="purchase-qty" className={FIELD_LABEL}>
                    Quantity received ({selectedPurchaseRaw?.unit ?? 'unit'})
                  </label>
                  <input
                    id="purchase-qty"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={purchaseForm.qtyPurchased}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPurchaseForm((prev) => (prev ? { ...prev, qtyPurchased: value } : prev));
                      clearPurchaseFieldError('qtyPurchased');
                    }}
                    aria-invalid={Boolean(purchaseFieldErrors.qtyPurchased)}
                    aria-describedby={purchaseFieldErrors.qtyPurchased ? 'purchase-qty-error' : 'purchase-qty-help'}
                    className={`${ADMIN_INPUT} tabular-price`}
                  />
                  {purchaseFieldErrors.qtyPurchased ? (
                    <p id="purchase-qty-error" className={FIELD_ERROR}>
                      {purchaseFieldErrors.qtyPurchased}
                    </p>
                  ) : (
                    <p id="purchase-qty-help" className={FIELD_HELPER}>
                      Whole units or weight received on this delivery.
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="purchase-total" className={FIELD_LABEL}>
                    Invoice total (Rp)
                  </label>
                  <input
                    id="purchase-total"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={purchaseForm.totalCostIdr}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPurchaseForm((prev) => (prev ? { ...prev, totalCostIdr: value } : prev));
                      clearPurchaseFieldError('totalCostIdr');
                    }}
                    aria-invalid={Boolean(purchaseFieldErrors.totalCostIdr)}
                    aria-describedby={purchaseFieldErrors.totalCostIdr ? 'purchase-total-error' : 'purchase-total-help'}
                    className={`${ADMIN_INPUT} tabular-price`}
                  />
                  {purchaseFieldErrors.totalCostIdr ? (
                    <p id="purchase-total-error" className={FIELD_ERROR}>
                      {purchaseFieldErrors.totalCostIdr}
                    </p>
                  ) : (
                    <p id="purchase-total-help" className={FIELD_HELPER}>
                      Whole rupiah for the full delivery. The unit cost is derived from this total.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="purchase-expiry" className={FIELD_LABEL}>
                    Expiry date (optional)
                  </label>
                  <DatePicker
                    id="purchase-expiry"
                    value={purchaseForm.expiryDate}
                    onChange={(value) => setPurchaseForm((prev) => (prev ? { ...prev, expiryDate: value } : prev))}
                    placeholder="Any date"
                    ariaLabel="Expiry date"
                  />
                  <p id="purchase-expiry-hint" className={FIELD_HELPER}>
                    {selectedPurchaseRaw?.shelfLifeDays != null
                      ? `Leave empty to use the shelf life of ${selectedPurchaseRaw.shelfLifeDays} days from today.`
                      : 'Leave empty for no expiry date.'}
                  </p>
                </div>
                <div>
                  <label htmlFor="purchase-note" className={FIELD_LABEL}>
                    Note (optional)
                  </label>
                  <input
                    id="purchase-note"
                    type="text"
                    maxLength={240}
                    value={purchaseForm.note}
                    onChange={(e) => setPurchaseForm((prev) => (prev ? { ...prev, note: e.target.value } : prev))}
                    placeholder="Delivery or invoice note"
                    className={ADMIN_INPUT}
                  />
                  <p className={FIELD_HELPER}>Shown on the lot record and recent purchases.</p>
                </div>
              </div>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={closePurchase}
                disabled={purchaseSaving}
                className={compactSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={purchaseSaving} className={compactPrimary}>
                {purchaseSaving ? 'Saving...' : 'Save Purchase'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
