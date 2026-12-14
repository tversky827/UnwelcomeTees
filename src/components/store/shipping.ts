import { formatMoney } from "@/lib/money";
import type { ShippingMode } from "@/lib/types";

export interface ShippingSettings {
  shipping_mode: ShippingMode;
  free_shipping_threshold_cents: number;
  flat_shipping_cents: number;
}

/** Human-readable shipping line for cart/product pages. */
export function shippingMessage(s: ShippingSettings, merchandiseCents?: number, firstItemCents?: number): string {
  switch (s.shipping_mode) {
    case "free":
      return "Free shipping. We're as surprised as you are.";
    case "flat":
      return `Flat ${formatMoney(s.flat_shipping_cents)} shipping.`;
    case "free_over_threshold": {
      if (merchandiseCents !== undefined && merchandiseCents >= s.free_shipping_threshold_cents) return "You've unlocked free shipping.";
      if (merchandiseCents !== undefined && merchandiseCents > 0) return `${formatMoney(s.free_shipping_threshold_cents - merchandiseCents)} away from free shipping.`;
      return `Free shipping over ${formatMoney(s.free_shipping_threshold_cents)}.`;
    }
    default:
      return firstItemCents ? `Shipping from ${formatMoney(firstItemCents)} (US), calculated at checkout.` : "Shipping calculated at checkout.";
  }
}

/** Delivery window: production (2–5 business days) + transit (3–7). */
export function deliveryWindow(from = new Date()): string {
  const add = (d: Date, days: number) => {
    const r = new Date(d);
    let added = 0;
    while (added < days) {
      r.setDate(r.getDate() + 1);
      if (r.getDay() !== 0 && r.getDay() !== 6) added++;
    }
    return r;
  };
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(add(from, 5))} – ${fmt(add(from, 12))}`;
}
