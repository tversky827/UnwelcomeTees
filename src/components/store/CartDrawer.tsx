"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatMoney } from "@/lib/money";
import { startCheckout } from "@/lib/checkout-client";
import { toast } from "@/components/ui/Toast";
import { shippingMessage, type ShippingSettings } from "./shipping";

export function CartDrawer({ settings }: { settings: ShippingSettings }) {
  const cart = useCart();
  const [loading, setLoading] = useState(false);
  const checkout = async () => {
    setLoading(true);
    try {
      await startCheckout(cart.lines, cart.discountCode);
    } catch (err) {
      const e = err as Error & { status?: number; data?: { details?: { variantIds?: string[] } } };
      if (e.status === 409 && e.data?.details?.variantIds) {
        e.data.details.variantIds.forEach((id) => cart.remove(id));
        toast.error("Some items sold out or were pulled. We removed them — review your cart.");
      } else toast.error(e.message);
      setLoading(false);
    }
  };
  return (
    <Modal open={cart.open} onClose={() => cart.setOpen(false)} title={`Cart (${cart.count})`} side>
      {cart.lines.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-6 py-24 text-center">
          <p className="display text-4xl">Empty.</p>
          <p className="mt-2 text-sm text-ash">Just like your inbox after you set an out-of-office.</p>
          <Button className="mt-6" variant="secondary" onClick={() => cart.setOpen(false)}>Keep browsing</Button>
        </div>
      ) : (
        <div className="flex min-h-full flex-col">
          <ul className="flex-1 divide-y divide-white/10 px-5">
            {cart.lines.map((l) => (
              <li key={l.variantId} className="flex gap-4 py-4">
                <Link href={`/products/${l.slug}`} onClick={() => cart.setOpen(false)} className="relative h-24 w-20 shrink-0 overflow-hidden bg-graphite">
                  {l.image && <Image src={l.image} alt={l.title} fill sizes="80px" className="object-cover" />}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex justify-between gap-2">
                    <Link href={`/products/${l.slug}`} onClick={() => cart.setOpen(false)} className="text-sm font-semibold leading-tight hover:underline">{l.title}</Link>
                    <span className="text-sm">{formatMoney(l.priceCents * l.quantity)}</span>
                  </div>
                  <span className="mt-1 text-xs text-ash">{l.variantTitle}</span>
                  <div className="mt-auto flex items-center justify-between pt-2">
                    <Qty value={l.quantity} onChange={(q) => cart.setQuantity(l.variantId, q)} />
                    <button onClick={() => cart.remove(l.variantId)} className="label text-ash hover:text-bone">Remove</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 border-t border-white/10 bg-charcoal px-5 py-5">
            <div className="flex justify-between text-sm"><span className="text-fog">Subtotal</span><span>{formatMoney(cart.subtotalCents)}</span></div>
            <p className="mt-1 text-xs text-ash">{shippingMessage(settings, cart.subtotalCents)} Taxes & discounts at checkout.</p>
            <Button size="lg" className="mt-4 w-full" onClick={checkout} loading={loading}>Checkout</Button>
            <Link href="/cart" onClick={() => cart.setOpen(false)} className="label mt-3 block text-center text-ash hover:text-bone">View cart / add code</Link>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function Qty({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="inline-flex items-center border border-white/20">
      <button className="h-8 w-8 text-fog hover:text-bone" onClick={() => onChange(value - 1)} aria-label="Decrease quantity">−</button>
      <span className="w-8 text-center text-sm tabular-nums">{value}</span>
      <button className="h-8 w-8 text-fog hover:text-bone disabled:opacity-30" disabled={value >= 20} onClick={() => onChange(value + 1)} aria-label="Increase quantity">+</button>
    </div>
  );
}
