import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { Container } from "@/components/store/Section";
import { StatusBadge } from "@/components/ui/Badge";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { Address, Order, OrderItem, Shipment } from "@/lib/types";

export const metadata: Metadata = { title: "Order details", robots: { index: false } };
export const dynamic = "force-dynamic";

const STEPS = [
  { key: "paid", label: "Order placed" },
  { key: "production", label: "In production" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
];

function stepIndex(o: Order): number {
  if (o.fulfillment_status === "delivered" || o.status === "delivered") return 3;
  if (["shipped", "partially_shipped"].includes(o.fulfillment_status)) return 2;
  if (["submitted", "in_production"].includes(o.fulfillment_status)) return 1;
  return 0;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/account/orders/${id}`);
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) notFound();
  const [{ data: items }, { data: shipments }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id),
    supabase.from("shipments").select("*").eq("order_id", id).order("created_at"),
  ]);
  const o = order as Order;
  const addr = o.shipping_address as Address | null;
  const step = stepIndex(o);
  const cancelled = ["refunded", "cancelled"].includes(o.status) || o.fulfillment_status === "cancelled";

  return (
    <Container className="max-w-4xl pt-12">
      <div className="label mb-2 text-ash">{new Date(o.paid_at ?? o.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-6xl">Order #{o.order_number}</h1>
        <StatusBadge status={o.status} />
      </div>

      {!cancelled ? (
        <ol className="mt-10 grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <div className={cn("h-1", i <= step ? "bg-bone" : "bg-smoke")} />
              <div className={cn("label mt-2 !text-[10px]", i <= step ? "text-bone" : "text-ash")}>{s.label}</div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-8 border border-white/10 bg-charcoal px-4 py-3 text-sm text-fog">
          This order was {o.status === "refunded" ? "refunded" : "cancelled"}{o.refunded_cents ? ` (${formatMoney(o.refunded_cents)} returned to your card)` : ""}.
        </p>
      )}

      {(shipments as Shipment[] | null)?.length ? (
        <section className="mt-10">
          <h2 className="label mb-3 text-fog">Tracking</h2>
          <ul className="space-y-2">
            {(shipments as Shipment[]).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 px-4 py-3 text-sm">
                <span>{s.carrier?.toUpperCase() ?? "Carrier"} · {s.tracking_number}{s.delivered_at ? " · Delivered" : ""}</span>
                {s.tracking_url && <a href={s.tracking_url} target="_blank" rel="noopener noreferrer" className="label text-bone underline underline-offset-4">Track package ↗</a>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="label mb-3 text-fog">Items</h2>
        <ul className="divide-y divide-white/10 border-y border-white/10">
          {((items ?? []) as OrderItem[]).map((i) => (
            <li key={i.id} className="flex items-center gap-4 py-4">
              <div className="relative h-20 w-16 shrink-0 overflow-hidden bg-graphite">{i.image_url && <Image src={i.image_url} alt="" fill sizes="64px" className="object-cover" />}</div>
              <div className="flex-1"><div className="font-semibold">{i.title}</div><div className="text-sm text-ash">{i.variant_title} × {i.quantity}</div></div>
              <div className="tabular-nums">{formatMoney(i.unit_price_cents * i.quantity, o.currency)}</div>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        {addr && (
          <section>
            <h2 className="label mb-2 text-fog">Shipping to</h2>
            <address className="text-sm not-italic leading-relaxed text-ash">
              {addr.first_name} {addr.last_name}<br />{addr.address1}{addr.address2 ? <>, {addr.address2}</> : null}<br />
              {addr.city}{addr.region ? `, ${addr.region}` : ""} {addr.zip}<br />{addr.country}
            </address>
          </section>
        )}
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-ash">Subtotal</dt><dd>{formatMoney(o.subtotal_cents)}</dd></div>
          {o.discount_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Discount{o.discount_code ? ` (${o.discount_code})` : ""}</dt><dd>−{formatMoney(o.discount_cents)}</dd></div>}
          <div className="flex justify-between"><dt className="text-ash">Shipping</dt><dd>{formatMoney(o.shipping_cents)}</dd></div>
          {o.tax_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Tax</dt><dd>{formatMoney(o.tax_cents)}</dd></div>}
          <div className="flex justify-between border-t border-white/10 pt-2 font-semibold"><dt>Total</dt><dd>{formatMoney(o.total_cents)}</dd></div>
        </dl>
      </div>
      <p className="mt-10 text-sm text-ash">Problem with this order? Email us with #{o.order_number} — misprints and damage are covered for 30 days.</p>
    </Container>
  );
}
