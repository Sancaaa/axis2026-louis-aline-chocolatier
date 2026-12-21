import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { BoxTemplate, EventTheme, FlavourProfileItem, SkuItem, StorefrontBootstrap, TopperPreset } from '../types';
import { mergePackagingThemes, resolvePackageThemeId } from '../data/packagingPresets';

interface StorefrontContextValue {
  data: StorefrontBootstrap | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refreshStock: () => Promise<void>;
  boxesById: Record<string, BoxTemplate>;
  themesById: Record<string, EventTheme>;
  toppersById: Record<string, TopperPreset>;
  skusById: Record<string, SkuItem>;
  flavourProfiles: FlavourProfileItem[];
  artFlavors: SkuItem[];
  passionFlavors: SkuItem[];
  mendiantCoins: SkuItem[];
  allPralines: SkuItem[];
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<StorefrontBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<StorefrontBootstrap>('/api/storefront/bootstrap');
      setData({
        ...res,
        themes: mergePackagingThemes(res.themes),
        packages: res.packages.map((pkg) => ({
          ...pkg,
          themeId: pkg.boxTemplateId ? resolvePackageThemeId(pkg.id, pkg.themeId) : pkg.themeId,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load atelier data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshStock = useCallback(async () => {
    try {
      const res = await apiFetch<{ stock: Record<string, { onHand: number; reserved: number; available: number }> }>(
        '/api/storefront/stock'
      );
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          skus: prev.skus.map((s) => (res.stock[s.id] ? { ...s, ...res.stock[s.id] } : s)),
        };
      });
    } catch {
      /* ignore silent poll failure */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const derived = useMemo(() => {
    const boxesById: Record<string, BoxTemplate> = {};
    const themesById: Record<string, EventTheme> = {};
    const toppersById: Record<string, TopperPreset> = {};
    const skusById: Record<string, SkuItem> = {};
    const artFlavors: SkuItem[] = [];
    const passionFlavors: SkuItem[] = [];
    const mendiantCoins: SkuItem[] = [];

    if (data) {
      data.boxes.forEach((b) => (boxesById[b.id] = b));
      data.themes.forEach((t) => (themesById[t.id] = t));
      data.toppers.forEach((tp) => (toppersById[tp.id] = tp));
      data.skus.forEach((s) => {
        skusById[s.id] = s;
        if (s.skuType === 'art_praline') artFlavors.push(s);
        else if (s.skuType === 'passion_praline') passionFlavors.push(s);
        else if (s.skuType === 'mendiant_coin') mendiantCoins.push(s);
      });
    }
    return { boxesById, themesById, toppersById, skusById, artFlavors, passionFlavors, mendiantCoins, allPralines: [...artFlavors, ...passionFlavors] };
  }, [data]);

  return (
    <StorefrontContext.Provider
      value={{
        data,
        loading,
        error,
        refresh,
        refreshStock,
        flavourProfiles: data?.flavourProfiles ?? [],
        ...derived,
      }}
    >
      {children}
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) throw new Error('useStorefront must be used inside StorefrontProvider');
  return ctx;
}
