"use client";
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from "react";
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

/**
 * localStorage-backed external store (useSyncExternalStore): hydration-safe
 * (server snapshot is empty) and in sync across tabs via the storage event.
 */
type Stored = { lines: CartLine[]; discountCode: string | null };
const EMPTY: Stored = { lines: [], discountCode: null };
let cache: Stored | null = null;
const listeners = new Set<() => void>();

function readStore(): Stored {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "null");
    cache = parsed ? { lines: Array.isArray(parsed.lines) ? parsed.lines : [], discountCode: parsed.discountCode ?? null } : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}
function writeStore(update: (prev: Stored) => Stored) {
  cache = update(readStore());
  try { localStorage.setItem(KEY, JSON.stringify({ ...cache, updatedAt: Date.now() })); } catch {}
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
const noopSubscribe = () => () => {};

export function CartProvider({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, readStore, () => EMPTY);
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const { lines, discountCode } = stored;
  const [open, setOpen] = useState(false);
  const setLines = useCallback((fn: (prev: CartLine[]) => CartLine[]) => writeStore((s) => ({ ...s, lines: fn(s.lines) })), []);
  const setDiscount = useCallback((code: string | null) => writeStore((s) => ({ ...s, discountCode: code })), []);

  const add = useCallback((line: Omit<CartLine, "quantity">, quantity = 1) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.variantId === line.variantId);
      if (existing) return prev.map((l) => (l.variantId === line.variantId ? { ...l, ...line, quantity: Math.min(l.quantity + quantity, 20) } : l));
      return [...prev, { ...line, quantity }];
    });
    track("add_to_cart", { productId: line.productId, quantity, valueCents: line.priceCents * quantity, name: line.title });
    setOpen(true);
  }, [setLines]);

  const setQuantity = useCallback((variantId: string, quantity: number) => {
    setLines((prev) => (quantity <= 0 ? prev.filter((l) => l.variantId !== variantId) : prev.map((l) => (l.variantId === variantId ? { ...l, quantity: Math.min(quantity, 20) } : l))));
  }, [setLines]);
  const remove = useCallback((variantId: string) => setLines((prev) => prev.filter((l) => l.variantId !== variantId)), [setLines]);
  const clear = useCallback(() => writeStore(() => EMPTY), []);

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
  }), [lines, discountCode, open, ready, add, setQuantity, remove, clear, setDiscount]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
