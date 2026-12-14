"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { trackPurchase } from "@/lib/analytics/client";

/** Clears the cart, fires pixel purchase events once, and polls until the webhook lands. */
export function PurchaseComplete({ confirmed, order }: {
  confirmed: boolean;
  order: { id: string; totalCents: number; items: { id: string; name: string; quantity: number; priceCents: number }[] } | null;
}) {
  const { clear, ready } = useCart();
  const router = useRouter();

  useEffect(() => { if (ready) clear(); }, [ready, clear]);

  useEffect(() => {
    if (!order) return;
    const key = `uw_purchase_${order.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {}
    trackPurchase(order.id, order.totalCents, order.items);
  }, [order]);

  useEffect(() => {
    if (confirmed) return;
    let n = 0;
    const t = setInterval(() => {
      if (++n > 20) return clearInterval(t);
      router.refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [confirmed, router]);

  return null;
}
