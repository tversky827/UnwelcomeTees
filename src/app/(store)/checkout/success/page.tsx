import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { Container } from "@/components/store/Section";
import { ButtonLink } from "@/components/ui/Button";
import { PurchaseComplete } from "@/components/store/PurchaseComplete";
import { formatMoney } from "@/lib/money";
import type { Order, OrderItem } from "@/lib/types";

export const metadata: Metadata = { title: "Order confirmed", robots: { index: false } };
export const dynamic = "force-dynamic";

async function loadOrder(sessionId: string): Promise<{ order: Order; items: OrderItem[] } | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("*").eq("stripe_checkout_session_id", sessionId).maybeSingle();
  if (!order) return null;
  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id);
  return { order: order as Order, items: (items ?? []) as OrderItem[] };
}

export default async function CheckoutSuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id = "" } = await searchParams;
  const data = await loadOrder(session_id);
  const confirmed = data && data.order.payment_status !== "unpaid";

  return (
    <Container className="max-w-3xl pb-10 pt-16">
      <PurchaseComplete
        confirmed={Boolean(confirmed)}
        order={confirmed ? {
          id: data!.order.id,
          totalCents: data!.order.total_cents,
          items: data!.items.map((i) => ({ id: i.product_id ?? i.id, name: i.title, quantity: i.quantity, priceCents: i.unit_price_cents })),
        } : null}
      />
      <div className="label mb-4 text-signal">{confirmed ? "Payment received" : "Confirming payment"}</div>
      <h1 className="display distressed text-6xl sm:text-8xl">{confirmed ? "Bold choice." : "Hang tight."}</h1>
      {!data ? (
        <p className="mt-6 text-fog">We couldn&apos;t find that order. If you were charged, your confirmation email is on its way — or <Link href="/contact" className="underline">contact us</Link>.</p>
      ) : !confirmed ? (
        <p className="mt-6 text-fog">Stripe is confirming your payment. This page refreshes automatically — it usually takes a few seconds.</p>
      ) : (
        <>
          <p className="mt-6 text-lg text-fog">Order <span className="text-bone">#{data.order.order_number}</span> is confirmed and headed to production. A confirmation email is on its way to {data.order.email ?? "you"}. Tracking follows when it ships.</p>
          <ul className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {data.items.map((i) => (
              <li key={i.id} className="flex items-center gap-4 py-4">
                <div className="relative h-20 w-16 shrink-0 overflow-hidden bg-graphite">{i.image_url && <Image src={i.image_url} alt="" fill sizes="64px" className="object-cover" />}</div>
                <div className="flex-1"><div className="font-semibold">{i.title}</div><div className="text-sm text-ash">{i.variant_title} × {i.quantity}</div></div>
                <div className="tabular-nums">{formatMoney(i.unit_price_cents * i.quantity, data.order.currency)}</div>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ash">Subtotal</dt><dd>{formatMoney(data.order.subtotal_cents)}</dd></div>
            {data.order.discount_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Discount</dt><dd>−{formatMoney(data.order.discount_cents)}</dd></div>}
            <div className="flex justify-between"><dt className="text-ash">Shipping</dt><dd>{formatMoney(data.order.shipping_cents)}</dd></div>
            {data.order.tax_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Tax</dt><dd>{formatMoney(data.order.tax_cents)}</dd></div>}
            <div className="flex justify-between border-t border-white/10 pt-2 text-base font-semibold"><dt>Total</dt><dd>{formatMoney(data.order.total_cents)}</dd></div>
          </dl>
        </>
      )}
      <div className="mt-12 flex flex-wrap gap-3">
        <ButtonLink href="/shop">Keep shopping</ButtonLink>
        <ButtonLink href="/account" variant="secondary">Track in your account</ButtonLink>
      </div>
    </Container>
  );
}
