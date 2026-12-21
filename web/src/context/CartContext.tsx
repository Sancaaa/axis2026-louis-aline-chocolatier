import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CartItem } from '../types';

const CART_KEY = 'la_cart_v1';

interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  subtotalIdr: number;
  /** Total quantity of each SKU already allocated inside the customer's cart */
  cartSkuUsage: Record<string, number>;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (item: Omit<CartItem, 'cartId'>) => void;
  updateQty: (cartId: string, qty: number) => void;
  removeItem: (cartId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      /* private mode */
    }
  }, [items]);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const addItem = useCallback((item: Omit<CartItem, 'cartId'>) => {
    const cartId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev, { ...item, cartId }]);
  }, []);

  const updateQty = useCallback((cartId: string, qty: number) => {
    if (qty <= 0) {
      setItems((prev) => prev.filter((i) => i.cartId !== cartId));
    } else {
      setItems((prev) => prev.map((i) => (i.cartId === cartId ? { ...i, qty: Math.min(20, qty) } : i)));
    }
  }, []);

  const removeItem = useCallback((cartId: string) => {
    setItems((prev) => prev.filter((i) => i.cartId !== cartId));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const derived = useMemo(() => {
    const totalCount = items.reduce((s, i) => s + i.qty, 0);
    const subtotalIdr = items.reduce((s, i) => s + i.unitPriceIdr * i.qty, 0);
    const cartSkuUsage: Record<string, number> = {};
    for (const item of items) {
      for (const [skuId, q] of Object.entries(item.consumedSkus || {})) {
        cartSkuUsage[skuId] = (cartSkuUsage[skuId] || 0) + q * item.qty;
      }
    }
    return { totalCount, subtotalIdr, cartSkuUsage };
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        ...derived,
        drawerOpen,
        openDrawer,
        closeDrawer,
        addItem,
        updateQty,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
