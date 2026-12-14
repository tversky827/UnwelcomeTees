"use client";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Button, ButtonLink } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { formatMoney } from "@/lib/money";
import { startCheckout } from "@/lib/checkout-client";
import { Qty } from "./CartDrawer";
import { shippingMessage, type ShippingSettings } from "./shipping";

interface Applied { code: string; amountCents: number; description: string | null }

export function CartView({ settings }: { settings: ShippingSettings }) {
  const cart = useCart();
  const params = useSearchParams();
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<Applied | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [loading, setLoading] = useState(false);

  const apply = async (c: string) => {
    if (!c.trim()) return;
    setApplying(true);
    setCodeError(null);
    try {
      const r = await api<Applied>("/api/discount", { method: "POST", json: { code: c.trim(), subtotalCents: cart.subtotalCents } });
      setApplied(r);
      cart.setDiscountCode(r.code);
    } catch (err) {
      setApplied(null);
      cart.setDiscountCode(null);
      setCodeError((err as Error).message);
    } finally {
      setApplying(false);
    }
  };

  // Re-validate a remembered code when subtotal changes.
  const { ready, discountCode, subtotalCents } = cart;
  useEffect(() => {
    if (ready && discountCode && subtotalCents > 0) {
      api<Applied>("/api/discount", { method: "POST", json: { code: discountCode, subtotalCents } })
        .then(setApplied)
        .catch(() => setApplied(null));
    }
  }, [ready, discountCode, subtotalCents]);

  const checkout = async () => {
    setLoading(true);
    try {
      await startCheckout(cart.lines, applied?.code ?? null);
    } catch (err) {
      const e = err as Error & { status?: number; data?: { details?: { variantIds?: string[] } } };
      if (e.status === 409 && e.data?.details?.variantIds) {
        e.data.details.variantIds.forEach((id) => cart.remove(id));
        toast.error("Some items are no longer available and were removed. Review your cart and try again.");
      } else if (e.status === 400 && cart.discountCode) {
        cart.setDiscountCode(null);
        setApplied(null);
        toast.error(e.message);
      } else toast.error(e.message);
      setLoading(false);
    }
  };

  if (!cart.ready) return <div className="py-24" />;
  if (!cart.lines.length) {
    return (
      <div className="py-24 text-center">
        <p className="display text-5xl">Nothing here.</p>
        <p className="mt-3 text-ash">Your cart is as empty as our apology inbox.</p>
        <ButtonLink href="/shop" className="mt-8" size="lg">Go shopping</ButtonLink>
      </div>
    );
  }
  const discount = applied?.amountCents ?? 0;
  return (
    <div className="mt-10 grid gap-12 lg:grid-cols-12">
      {params.get("cancelled") && (
        <p className="border border-white/15 bg-charcoal px-4 py-3 text-sm text-fog lg:col-span-12">Checkout cancelled. Your cart is still here — commitment issues are valid.</p>
      )}
      <ul className="divide-y divide-white/10 border-y border-white/10 lg:col-span-8">
        {cart.lines.map((l) => (
          <li key={l.variantId} className="flex gap-4 py-5 sm:gap-6">
            <Link href={`/products/${l.slug}`} className="relative h-32 w-24 shrink-0 overflow-hidden bg-graphite sm:h-40 sm:w-32">
              {l.image && <Image src={l.image} alt={l.title} fill sizes="128px" className="object-cover" />}
            </Link>
            <div className="flex flex-1 flex-col">
              <div className="flex justify-between gap-4">
                <div>
                  <Link href={`/products/${l.slug}`} className="font-semibold hover:underline">{l.title}</Link>
                  <div className="mt-1 text-sm text-ash">{l.variantTitle}</div>
                  <div className="mt-1 text-sm text-ash">{formatMoney(l.priceCents)} each</div>
                </div>
                <div className="tabular-nums">{formatMoney(l.priceCents * l.quantity)}</div>
              </div>
              <div className="mt-auto flex items-center justify-between pt-3">
                <Qty value={l.quantity} onChange={(q) => cart.setQuantity(l.variantId, q)} />
                <button onClick={() => cart.remove(l.variantId)} className="label text-ash hover:text-bone">Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <aside className="lg:col-span-4">
        <div className="space-y-4 border border-white/10 bg-charcoal p-6 lg:sticky lg:top-24">
          <div className="flex justify-between text-sm"><span className="text-fog">Subtotal</span><span className="tabular-nums">{formatMoney(cart.subtotalCents)}</span></div>
          {discount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-fog">Discount ({applied!.code}) <button className="ml-1 text-ash underline" onClick={() => { setApplied(null); cart.setDiscountCode(null); }}>remove</button></span>
              <span className="tabular-nums text-ok">−{formatMoney(discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm"><span className="text-fog">Shipping</span><span className="text-ash">At checkout</span></div>
          <p className="text-xs text-ash">{shippingMessage(settings, cart.subtotalCents - discount)}</p>
          <div className="flex justify-between border-t border-white/10 pt-4 font-semibold"><span>Estimated total</span><span className="tabular-nums">{formatMoney(cart.subtotalCents - discount)}</span></div>
          {!applied && (
            <form onSubmit={(e) => { e.preventDefault(); apply(code); }} className="flex gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Discount code" aria-label="Discount code" className="admin-input" />
              <Button type="submit" variant="secondary" loading={applying}>Apply</Button>
            </form>
          )}
          {codeError && <p className="text-xs text-bad">{codeError}</p>}
          <Button size="lg" className="w-full" onClick={checkout} loading={loading}>Checkout securely</Button>
          <p className="text-center text-[11px] text-ash">Cards, Apple Pay & Google Pay via Stripe. Made to order — ships in ~2–5 business days.</p>
        </div>
      </aside>
    </div>
  );
}
