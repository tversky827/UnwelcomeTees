"use client";
import { api } from "@/lib/fetcher";
import { sessionId, track } from "@/lib/analytics/client";
import type { CartLine } from "@/lib/types";

/** Starts Stripe Checkout for the current cart and redirects. */
export async function startCheckout(lines: CartLine[], discountCode: string | null): Promise<void> {
  track("begin_checkout", { valueCents: lines.reduce((s, l) => s + l.priceCents * l.quantity, 0) });
  const { url } = await api<{ url: string }>("/api/checkout", {
    method: "POST",
    json: { lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), discountCode, sessionId: sessionId() },
  });
  window.location.href = url;
}
