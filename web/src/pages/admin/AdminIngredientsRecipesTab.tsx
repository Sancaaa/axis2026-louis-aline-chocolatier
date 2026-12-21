import React, { useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cleanLedgerText, formatRp } from '../../lib/format';
import { Dialog } from '../../components/ui/overlay';
import { AdminSelect } from '../../components/ui/select';
import {
  ADMIN_INPUT,
  ADMIN_PRIMARY_BUTTON,
  ADMIN_SECONDARY_BUTTON,
  ADMIN_TH,
  FOCUS_RING,
} from '../../components/ui/admin';

export interface RecipeLine {
  rawMaterialId: string;
  rawName: string;
  unit: string;
  qtyPerUnit: number;
  unitCost: number;
  lineCostIdr: number;
}

export interface RecipeRawMaterial {
  id: string;
  name: string;
  unit: string;
  weightedAvgCost: number;
  stockQty?: number;
}

export interface RecipeSkuSummary {
  id: string;
  name: string;
  skuType: string;
  shape?: string | null;
  isMolded?: number;
  isActive?: number;
  movingAvgCostIdr?: number;
  recipeLineCount: number;
  estimatedRecipeUnitCostIdr: number;
  recipe: RecipeLine[];
}

interface AdminIngredientsRecipesTabProps {
  skus: RecipeSkuSummary[];
  rawMaterials: RecipeRawMaterial[];
  recipesBySku: Record<string, RecipeLine[]>;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onSaved: (message: string) => void | Promise<void>;
}

interface DraftLine {
  key: string;
  rawMaterialId: string;
  qtyText: string;
}

type RecipeFilter = 'all' | 'has' | 'needs';

const FIELD_LABEL = 'block text-sm font-medium text-[#2F140D] mb-1.5';
const FIELD_HELPER = 'mt-1.5 text-xs text-[#5C4640]';

const SKU_TYPE_LABELS: Record<string, string> = {
  art_praline: 'Art Praline',
  passion_praline: 'Passion Praline',
  mendiant: 'Mendiant',
  nama: 'Nama',
  box_packaging: 'Packaging',
  topper: 'Topper',
};

const SKU_TYPE_ORDER = ['art_praline', 'passion_praline', 'mendiant', 'nama', 'box_packaging', 'topper'];

const RECIPE_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All recipes' },
  { value: 'has', label: 'Has recipe' },
  { value: 'needs', label: 'Needs recipe' },
];

function formatQty(value: number): string {
  return Number.isFinite(value) ? String(value) : '0';
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? cleanLedgerText(err.message) : fallback;
}

function RecipeDialogHeader({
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

export function AdminIngredientsRecipesTab({
  skus,
  rawMaterials,
  recipesBySku,
  loading,
  loadError,
  onRetry,
  onSaved,
}: AdminIngredientsRecipesTabProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilter>('all');

  const [editingSku, setEditingSku] = useState<RecipeSkuSummary | null>(null);
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const draftCounterRef = useRef(0);

  const rawMap = useMemo(() => new Map(rawMaterials.map((rm) => [rm.id, rm])), [rawMaterials]);

  const rawOptions = useMemo(
    () => [
      { value: '', label: 'Choose raw material' },
      ...rawMaterials.map((rm) => ({
        value: rm.id,
        label: `${cleanLedgerText(rm.name)} (${rm.unit})`,
      })),
    ],
    [rawMaterials]
  );

  const typeOptions = useMemo(() => {
    const present = new Set(skus.map((sku) => sku.skuType));
    const ordered = [
      ...SKU_TYPE_ORDER.filter((type) => present.has(type)),
      ...Array.from(present)
        .filter((type) => !SKU_TYPE_ORDER.includes(type))
        .sort(),
    ];
    return [
      { value: 'all', label: 'All types' },
      ...ordered.map((type) => ({
        value: type,
        label: SKU_TYPE_LABELS[type] ?? type.replace(/_/g, ' '),
      })),
    ];
  }, [skus]);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const filteredSkus = skus.filter((sku) => {
    if (typeFilter !== 'all' && sku.skuType !== typeFilter) return false;
    if (recipeFilter === 'has' && sku.recipeLineCount === 0) return false;
    if (recipeFilter === 'needs' && sku.recipeLineCount > 0) return false;
    if (!normalizedQuery) return true;
    const haystack = [
      sku.name,
      cleanLedgerText(sku.name),
      sku.id,
      ...(sku.recipe ?? []).flatMap((line) => [line.rawName, line.rawMaterialId]),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
  const hasActiveFilter = trimmedQuery !== '' || typeFilter !== 'all' || recipeFilter !== 'all';

  function clearFilters() {
    setQuery('');
    setTypeFilter('all');
    setRecipeFilter('all');
  }

  function nextDraftKey(): string {
    draftCounterRef.current += 1;
    return `recipe-line-${draftCounterRef.current}`;
  }

  function openEditor(sku: RecipeSkuSummary) {
    const savedLines = recipesBySku[sku.id] ?? sku.recipe ?? [];
    setEditingSku(sku);
    setDraftLines(
      savedLines.map((line) => ({
        key: nextDraftKey(),
        rawMaterialId: line.rawMaterialId,
        qtyText: formatQty(line.qtyPerUnit),
      }))
    );
    setDialogError(null);
  }

  function closeEditor() {
    if (saving) return;
    setEditingSku(null);
    setDraftLines([]);
    setDialogError(null);
  }

  function addLine() {
    setDraftLines((prev) => [...prev, { key: nextDraftKey(), rawMaterialId: '', qtyText: '' }]);
    setDialogError(null);
  }

  function updateLine(key: string, patch: Partial<Pick<DraftLine, 'rawMaterialId' | 'qtyText'>>) {
    setDraftLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    setDialogError(null);
  }

  function removeLine(key: string) {
    setDraftLines((prev) => prev.filter((line) => line.key !== key));
    setDialogError(null);
  }

  async function submitRecipe(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSku || saving) return;

    const lines: Array<{ rawMaterialId: string; qtyPerUnit: number }> = [];
    const seen = new Set<string>();
    let validationError: string | null = null;

    for (const draft of draftLines) {
      const rawMaterialId = draft.rawMaterialId.trim();
      if (!rawMaterialId) {
        validationError = 'Choose a raw material for every line, or remove the blank line.';
        break;
      }
      const rm = rawMap.get(rawMaterialId);
      if (!rm) {
        validationError = 'Choose a raw material from the list for every line.';
        break;
      }
      const qtyText = draft.qtyText.trim();
      const qty = Number(qtyText);
      if (!qtyText || !Number.isFinite(qty) || qty <= 0) {
        validationError = `Enter a quantity greater than zero for ${cleanLedgerText(rm.name)}.`;
        break;
      }
      if (seen.has(rawMaterialId)) {
        validationError = `${cleanLedgerText(rm.name)} appears more than once. Remove the duplicate line.`;
        break;
      }
      seen.add(rawMaterialId);
      lines.push({ rawMaterialId, qtyPerUnit: qty });
    }

    if (validationError) {
      setDialogError(validationError);
      return;
    }

    setSaving(true);
    setDialogError(null);
    try {
      await apiFetch<{ ok: boolean; skuId: string; estimatedUnitCostIdr: number }>(
        `/api/admin/ingredients/recipes/${encodeURIComponent(editingSku.id)}`,
        {
          method: 'PUT',
          admin: true,
          body: JSON.stringify({ lines }),
        }
      );
      const skuName = cleanLedgerText(editingSku.name);
      const message =
        lines.length > 0
          ? `Saved the recipe for ${skuName}. Future production batches use the updated lines and cost.`
          : `Cleared the recipe for ${skuName}. Future production batches will not consume raw materials for it.`;
      setEditingSku(null);
      setDraftLines([]);
      await onSaved(message);
    } catch (err) {
      setDialogError(getErrorMessage(err, 'Unable to save this recipe. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  const draftEstimatedCost = draftLines.reduce((sum, line) => {
    const rm = rawMap.get(line.rawMaterialId);
    const qty = Number(line.qtyText);
    if (!rm || line.qtyText.trim() === '' || !Number.isFinite(qty) || qty <= 0) return sum;
    return sum + Math.round(qty * rm.weightedAvgCost);
  }, 0);

  const compactSecondary = `px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_SECONDARY_BUTTON}`;
  const compactPrimary = `px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${ADMIN_PRIMARY_BUTTON}`;
  const removeButton = `min-h-[44px] px-3 inline-flex items-center justify-center gap-2 rounded-[6px] border border-[#9B867B] text-sm text-[#2F140D] hover:bg-[#F5EFEA] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS_RING}`;
  const quietIconButton = `w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-[#5C4640] hover:text-[#2F140D] hover:bg-[#F5EFEA] transition-colors shrink-0 cursor-pointer ${FOCUS_RING}`;

  return (
    <>
      {loading ? (
        <div className="py-20 text-center">
          <p role="status" className="text-sm text-[#5C4640]">
            Loading SKUs and recipes
          </p>
        </div>
      ) : loadError && skus.length === 0 ? (
        <div className="py-16 px-4 max-w-xl mx-auto text-center space-y-4">
          <div
            role="alert"
            className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] text-left flex items-start gap-2.5"
          >
            <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button type="button" onClick={onRetry} className={compactPrimary}>
            Try Again
          </button>
        </div>
      ) : skus.length === 0 ? (
        <div className="py-16 px-4 text-center">
          <h2 className="text-[#2F140D]">No SKUs yet</h2>
          <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
            Finished SKUs appear here once they are added to the catalog. Then you can set the raw materials each
            unit uses.
          </p>
        </div>
      ) : (
        <>
          <div className="px-4 sm:px-5 pt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="w-full sm:w-72">
                <label htmlFor="recipes-search" className={FIELD_LABEL}>
                  Search SKUs
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#5C4640] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="recipes-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="SKU name, ID, or raw material"
                    className={`${ADMIN_INPUT} pl-9 pr-3.5`}
                  />
                </div>
              </div>
              <div className="w-full sm:w-48">
                <label htmlFor="recipes-type-filter" className={FIELD_LABEL}>
                  SKU type
                </label>
                <AdminSelect
                  id="recipes-type-filter"
                  value={typeFilter}
                  onValueChange={setTypeFilter}
                  options={typeOptions}
                />
              </div>
              <div className="w-full sm:w-48">
                <label htmlFor="recipes-recipe-filter" className={FIELD_LABEL}>
                  Recipe status
                </label>
                <AdminSelect
                  id="recipes-recipe-filter"
                  value={recipeFilter}
                  onValueChange={(value) => setRecipeFilter(value as RecipeFilter)}
                  options={RECIPE_FILTER_OPTIONS}
                />
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-5 pt-3 pb-1 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#5C4640]">
            <span>
              Showing <span className="tabular-price">{filteredSkus.length}</span> of{' '}
              <span className="tabular-price">{skus.length}</span> SKUs
            </span>
            <span>Recipe changes apply to future production batches only.</span>
          </div>

          {filteredSkus.length === 0 ? (
            <div className="py-16 px-4 text-center border-t border-[#E6DDD6] mt-3">
              <h2 className="text-[#2F140D]">No SKUs match</h2>
              <p className="text-sm text-[#5C4640] mt-1.5 max-w-[48ch] mx-auto">
                {trimmedQuery
                  ? `No SKUs match "${trimmedQuery}". Adjust the search, type, or recipe filter.`
                  : 'No SKUs match these filters. Choose another type or recipe status to see more.'}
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
                    SKUs with their recipe lines, estimated unit cost, and recipe action
                  </caption>
                  <thead>
                    <tr className="border-b border-[#E6DDD6] bg-[#FBF8F5]">
                      <th scope="col" className={`${ADMIN_TH} pl-5`}>
                        SKU
                      </th>
                      <th scope="col" className={ADMIN_TH}>
                        Recipe lines
                      </th>
                      <th scope="col" className={`${ADMIN_TH} text-right`}>
                        Estimated unit cost
                      </th>
                      <th scope="col" className={`${ADMIN_TH} pl-3 pr-5 text-right`}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD6]">
                    {filteredSkus.map((sku) => {
                      const lines = recipesBySku[sku.id] ?? sku.recipe ?? [];
                      const typeLabel = SKU_TYPE_LABELS[sku.skuType] ?? sku.skuType.replace(/_/g, ' ');
                      return (
                        <tr key={sku.id} className="hover:bg-[#F5EFEA]/50 transition-colors">
                          <th scope="row" className="py-3.5 pl-5 pr-3 align-top font-normal max-w-[300px]">
                            <div className="font-medium text-[#2F140D] break-words">
                              {cleanLedgerText(sku.name)}
                            </div>
                            <div className="text-xs text-[#5C4640] mt-0.5">
                              {cleanLedgerText(typeLabel)}{' '}
                              <span className="text-[#6E5851] break-all">{sku.id}</span>
                            </div>
                          </th>
                          <td className="py-3.5 px-3 align-top max-w-[420px]">
                            {lines.length === 0 ? (
                              <span className="text-[#5C4640] inline-flex items-center gap-2">
                                <span
                                  className="w-2 h-2 rounded-full bg-[#8E5E1E] shrink-0"
                                  aria-hidden="true"
                                />
                                Needs recipe
                              </span>
                            ) : (
                              <>
                                <ul className="space-y-0.5">
                                  {lines.map((line) => (
                                    <li key={line.rawMaterialId} className="text-[#2F140D] break-words">
                                      {cleanLedgerText(line.rawName)}{' '}
                                      <span className="tabular-price">
                                        {formatQty(line.qtyPerUnit)} {line.unit}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                                <div className="text-xs text-[#5C4640] mt-1">
                                  <span className="tabular-price">{lines.length}</span>{' '}
                                  {lines.length === 1 ? 'line' : 'lines'}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-top text-right tabular-price font-medium text-[#2F140D] whitespace-nowrap">
                            {formatRp(sku.estimatedRecipeUnitCostIdr)}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 align-top">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditor(sku)}
                                aria-label={`Edit recipe for ${cleanLedgerText(sku.name)}`}
                                title={lines.length > 0 ? 'Edit recipe' : 'Add recipe'}
                                className={quietIconButton}
                              >
                                <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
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
                aria-label="Recipes by SKU"
                className="lg:hidden mt-3 border-t border-[#E6DDD6] divide-y divide-[#E6DDD6]"
              >
                {filteredSkus.map((sku) => {
                  const lines = recipesBySku[sku.id] ?? sku.recipe ?? [];
                  const typeLabel = SKU_TYPE_LABELS[sku.skuType] ?? sku.skuType.replace(/_/g, ' ');
                  return (
                    <li key={sku.id} className="px-4 sm:px-5 py-4 flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm sm:text-[15px] font-medium text-[#2F140D] break-words">
                            {cleanLedgerText(sku.name)}
                          </p>
                          <p className="text-xs text-[#5C4640]">
                            {cleanLedgerText(typeLabel)}{' '}
                            <span className="text-[#6E5851] break-all">{sku.id}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditor(sku)}
                          aria-label={`Edit recipe for ${cleanLedgerText(sku.name)}`}
                          title={lines.length > 0 ? 'Edit recipe' : 'Add recipe'}
                          className={`${quietIconButton} shrink-0`}
                        >
                          <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-medium text-[#5C4640]">Recipe lines</div>
                        {lines.length === 0 ? (
                          <p className="text-sm text-[#5C4640] inline-flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-[#8E5E1E] shrink-0" aria-hidden="true" />
                            Needs recipe
                          </p>
                        ) : (
                          <>
                            <ul className="space-y-0.5">
                              {lines.map((line) => (
                                <li key={line.rawMaterialId} className="text-sm text-[#2F140D] break-words">
                                  {cleanLedgerText(line.rawName)}{' '}
                                  <span className="tabular-price">
                                    {formatQty(line.qtyPerUnit)} {line.unit}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <p className="text-xs text-[#5C4640]">
                              <span className="tabular-price">{lines.length}</span>{' '}
                              {lines.length === 1 ? 'line' : 'lines'}
                            </p>
                          </>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-medium text-[#5C4640]">Estimated unit cost</div>
                        <div className="text-sm font-medium text-[#2F140D] tabular-price">
                          {formatRp(sku.estimatedRecipeUnitCostIdr)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditor(sku)}
                        className={compactSecondary}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                        {lines.length > 0 ? 'Edit Recipe' : 'Add Recipe'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      <Dialog
        open={editingSku !== null}
        onClose={closeEditor}
        label={editingSku ? `Edit recipe for ${editingSku.name}` : 'Edit recipe'}
        maxWidthClass="max-w-3xl"
      >
        {editingSku ? (
          <form onSubmit={submitRecipe} noValidate>
            <RecipeDialogHeader
              title={editingSku.recipeLineCount > 0 ? 'Edit Recipe' : 'Add Recipe'}
              description={`Define the raw materials and quantities used to make one finished unit of ${cleanLedgerText(
                editingSku.name
              )}. Changes apply to future production batches only.`}
              onClose={closeEditor}
              closeDisabled={saving}
            />
            <div className="px-5 sm:px-6 py-5 space-y-5">
              {dialogError && (
                <div
                  role="alert"
                  className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex items-start gap-2.5"
                >
                  <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                  <span>{dialogError}</span>
                </div>
              )}

              <div className="space-y-4">
                {draftLines.map((line, index) => {
                  const rm = rawMap.get(line.rawMaterialId);
                  const parsedQty = Number(line.qtyText);
                  const hasValidQty =
                    line.qtyText.trim() !== '' && Number.isFinite(parsedQty) && parsedQty > 0;
                  const lineCost = rm && hasValidQty ? Math.round(parsedQty * rm.weightedAvgCost) : 0;
                  const rawFieldId = `${line.key}-raw`;
                  const qtyFieldId = `${line.key}-qty`;
                  return (
                    <div
                      key={line.key}
                      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_120px_auto] sm:items-end pb-4 border-b border-[#E6DDD6] last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <label htmlFor={rawFieldId} className={FIELD_LABEL}>
                          Raw material
                        </label>
                        <AdminSelect
                          id={rawFieldId}
                          value={line.rawMaterialId}
                          onValueChange={(value) => updateLine(line.key, { rawMaterialId: value })}
                          options={rawOptions}
                        />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={qtyFieldId} className={FIELD_LABEL}>
                          Quantity per unit
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id={qtyFieldId}
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={line.qtyText}
                            onChange={(e) => updateLine(line.key, { qtyText: e.target.value })}
                            placeholder="0"
                            className={`${ADMIN_INPUT} tabular-price`}
                          />
                          <span className="text-sm text-[#5C4640] min-w-[2rem] shrink-0">{rm ? rm.unit : ''}</span>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className={FIELD_LABEL}>Line cost</div>
                        <div className="min-h-[44px] flex items-center text-sm text-[#2F140D] tabular-price">
                          {formatRp(lineCost)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLine(line.key)}
                        aria-label={`Remove line ${index + 1}`}
                        disabled={saving}
                        className={removeButton}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  );
                })}

                <button type="button" onClick={addLine} disabled={saving} className={compactSecondary}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add line
                </button>

                {draftLines.length === 0 ? (
                  <p className={FIELD_HELPER}>
                    Saving with no lines clears this recipe. Future production batches will not consume raw materials
                    for it.
                  </p>
                ) : (
                  <p className={FIELD_HELPER}>
                    Quantities are per finished unit, for example grams of chocolate per piece.
                  </p>
                )}
              </div>

              <div className="rounded-[6px] bg-[#F5EFEA] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#2F140D]">Estimated unit cost</div>
                  <p className="text-xs text-[#5C4640]">
                    Calculated from current weighted average costs. Historical batch and finance costs stay
                    unchanged.
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-lg font-semibold text-[#2F140D] tabular-price">
                    {formatRp(draftEstimatedCost)}
                  </div>
                  <div className="text-xs text-[#5C4640]">per finished unit</div>
                </div>
              </div>
            </div>
            <div className="px-5 sm:px-6 py-4 border-t border-[#E6DDD6] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button type="button" onClick={closeEditor} disabled={saving} className={compactSecondary}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={compactPrimary}>
                {saving ? 'Saving...' : 'Save Recipe'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </>
  );
}
