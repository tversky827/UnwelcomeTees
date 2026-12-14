"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CartLine } from "@/lib/types";
import { track } from "@/lib/analytics/client";

/**
 * Cart state persisted in localStorage (survives reloads/visits) and synced
 * across tabs. Prices here are display-only; checkout re-prices server-side.
 */
interface CartState {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  discountCode: string | null;
  open: boolean;
  ready: boolean;
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  setDiscountCode: (code: string | null) => void;
  setOpen: (open: boolean) => void;
}

const CartContext = createContext<CartState | null>(null);
const KEY = "uw_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discountCode, setDiscount] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const load = () => {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setLines(Array.isArray(parsed.lines) ? parsed.lines : []);
          setDiscount(parsed.discountCode ?? null);
        }
      } catch {}
    };
    load();
    setReady(true);
    const onStorage = (e: StorageEvent) => e.key === KEY && load();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(KEY, JSON.stringify({ lines, discountCode, updatedAt: Date.now() })); } catch {}
  }, [lines, discountCode, ready]);

  const add = useCallback((line: Omit<CartLine, "quantity">, quantity = 1) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.variantId === line.variantId);
      if (existing) return prev.map((l) => (l.variantId === line.variantId ? { ...l, ...line, quantity: Math.min(l.quantity + quantity, 20) } : l));
      return [...prev, { ...line, quantity }];
    });
    track("add_to_cart", { productId: line.productId, quantity, valueCents: line.priceCents * quantity, name: line.title });
    setOpen(true);
  }, []);

  const setQuantity = useCallback((variantId: string, quantity: number) => {
    setLines((prev) => (quantity <= 0 ? prev.filter((l) => l.variantId !== variantId) : prev.map((l) => (l.variantId === variantId ? { ...l, quantity: Math.min(quantity, 20) } : l))));
  }, []);
  const remove = useCallback((variantId: string) => setLines((prev) => prev.filter((l) => l.variantId !== variantId)), []);
  const clear = useCallback(() => { setLines([]); setDiscount(null); }, []);

  const value = useMemo<CartState>(() => ({
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    subtotalCents: lines.reduce((s, l) => s + l.priceCents * l.quantity, 0),
    discountCode,
    open,
    ready,
    add,
    setQuantity,
    remove,
    clear,
    setDiscountCode: setDiscount,
    setOpen,
  }), [lines, discountCode, open, ready, add, setQuantity, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
