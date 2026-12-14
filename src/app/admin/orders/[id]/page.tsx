import Image from "next/image";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Section } from "@/components/admin/ui";
import { StatusBadge } from "@/components/ui/Badge";
import { OrderActions, AddressEditor, NoteEditor } from "@/components/admin/ops/OrderActions";
import { formatMoney } from "@/lib/money";
import type { FulfillmentJob, Order, OrderEvent, OrderItem, Shipment } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order" };

function Row({ label, value, strong, tone, hint }: { label: string; value: React.ReactNode; strong?: boolean; tone?: "bad" | "ok"; hint?: string }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "border-t border-white/10 pt-2 font-semibold" : ""}`}>
      <span className="text-ash">{label}{hint && <span className="ml-1 text-xs text-ash/70">({hint})</span>}</span>
      <span className={`tabular-nums ${tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : "text-bone"}`}>{value}</span>
    </div>
  );
}

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = createAdminClient();
  const [{ data: order }, { data: items }, { data: shipments }, { data: events }, { data: jobs }, { data: settings }] = await Promise.all([
    db.from("orders").select("*").eq("id", id).maybeSingle(),
    db.from("order_items").select("*").eq("order_id", id).order("created_at"),
    db.from("shipments").select("*").eq("order_id", id).order("created_at"),
    db.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("fulfillment_jobs").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("store_settings").select("stripe_fee_percent, stripe_fee_fixed_cents").eq("id", 1).maybeSingle(),
  ]);
  if (!order) notFound();
  const o = order as Order;
  const its = (items ?? []) as OrderItem[];
  const ships = (shipments ?? []) as Shipment[];
  const evs = (events ?? []) as OrderEvent[];
  const jbs = (jobs ?? []) as FulfillmentJob[];

  const stripeBase = process.env.STRIPE_SECRET_KEY?.startsWith("sk_live") ? "https://dashboard.stripe.com" : "https://dashboard.stripe.com/test";
  const estFee = o.stripe_fee_cents ?? Math.round((o.total_cents * Number(settings?.stripe_fee_percent ?? 2.9)) / 100) + (settings?.stripe_fee_fixed_cents ?? 30);
  const production = o.actual_production_cents ?? o.estimated_production_cents;
  const shipCost = o.actual_shipping_cost_cents ?? o.estimated_shipping_cost_cents;
  const addr = o.shipping_address;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/admin/orders", label: "Orders" }}
        title={`Order #${o.order_number}`}
        description={<>Placed {new Date(o.created_at).toLocaleString()}{o.paid_at && <> · paid {new Date(o.paid_at).toLocaleString()}</>}</>}
        actions={<div className="flex flex-wrap gap-2"><StatusBadge status={o.status} /><StatusBadge status={o.payment_status} /><StatusBadge status={o.fulfillment_status} /></div>}
      />

      {o.fulfillment_error && (
        <div className="rounded-sm border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-red-200">
          <div className="label mb-1 text-bad">Fulfillment problem</div>
          {o.fulfillment_error}
        </div>
      )}

      <OrderActions order={o} />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Section title={`Items (${its.reduce((s, i) => s + i.quantity, 0)})`}>
            <ul className="divide-y divide-white/5">
              {its.map((i) => (
                <li key={i.id} className="flex gap-4 py-3">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-sm bg-graphite">
                    {i.image_url && <Image src={i.image_url} alt={i.title} fill sizes="80px" className="object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">{i.title}</div>
                    <div className="text-ash">{i.variant_title} × {i.quantity}</div>
                    <div className="mt-1 font-mono text-xs text-ash">Printify product {i.provider_product_id} · variant {i.provider_variant_id}</div>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <div>{formatMoney(i.unit_price_cents * i.quantity)}</div>
                    {i.discount_cents > 0 && <div className="text-xs text-ash">−{formatMoney(i.discount_cents)}</div>}
                    <div className="text-xs text-ash">cost {formatMoney(i.unit_cost_cents * i.quantity)}</div>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Shipments & tracking">
            {ships.length ? (
              <ul className="space-y-2 text-sm">
                {ships.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-white/10 px-3 py-2">
                    <div>
                      <span className="label mr-2 text-fog">{s.carrier ?? "Carrier"}</span>
                      {s.tracking_url ? <a href={s.tracking_url} target="_blank" rel="noreferrer" className="font-mono underline-offset-2 hover:underline">{s.tracking_number}</a> : <span className="font-mono">{s.tracking_number}</span>}
                    </div>
                    <div className="text-xs text-ash">
                      {s.shipped_at && <>Shipped {new Date(s.shipped_at).toLocaleDateString()}</>}
                      {s.delivered_at && <> · Delivered {new Date(s.delivered_at).toLocaleDateString()}</>}
                      {s.notified_at ? " · customer notified" : " · not yet notified"}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ash">No shipments yet. Tracking appears automatically from Printify.</p>}
          </Section>

          <Section title="Timeline">
            {evs.length ? (
              <ol className="space-y-3">
                {evs.map((e) => (
                  <li key={e.id} className="grid grid-cols-[140px_1fr] gap-3 text-sm">
                    <span className="text-xs text-ash">{new Date(e.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
                    <div>
                      <span className={`label mr-2 ${e.type.includes("fail") || e.type.includes("dead") || e.type.includes("error") || e.type.includes("dispute") ? "text-bad" : "text-fog"}`}>{e.type}</span>
                      <span className="text-fog">{e.message}</span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-ash">No events.</p>}
          </Section>

          {jbs.length > 0 && (
            <Section title="Fulfillment jobs">
              <ul className="space-y-2 text-sm">
                {jbs.map((j) => (
                  <li key={j.id} className="rounded-sm border border-white/10 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="label text-fog">{j.kind.replace(/_/g, " ")}</span>
                      <span className="flex items-center gap-2 text-xs text-ash">
                        attempt {j.attempts}/{j.max_attempts}
                        {j.status === "failed" && <> · next {new Date(j.next_run_at).toLocaleTimeString()}</>}
                        <StatusBadge status={j.status} />
                      </span>
                    </div>
                    {j.last_error && <div className="mt-1 break-words font-mono text-xs text-red-200/80">{j.last_error}</div>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div className="space-y-6">
          <Section title="Customer">
            <div className="text-sm">
              <div className="font-medium">{o.customer_name ?? "—"}</div>
              {o.email && <a href={`mailto:${o.email}`} className="text-fog hover:text-bone">{o.email}</a>}
              {o.phone && <div className="text-ash">{o.phone}</div>}
              {o.user_id && <div className="label mt-2 text-ash">Registered customer</div>}
            </div>
            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="label mb-2 text-ash">Ship to</div>
              {addr ? (
                <address className="text-sm not-italic leading-relaxed text-fog">
                  {addr.first_name} {addr.last_name}<br />{addr.address1}{addr.address2 ? <>, {addr.address2}</> : null}<br />
                  {addr.city}{addr.region ? `, ${addr.region}` : ""} {addr.zip}<br />{addr.country}
                </address>
              ) : <p className="text-sm text-bad">No shipping address.</p>}
              {!o.provider_order_id && o.payment_status === "paid" && <AddressEditor orderId={o.id} address={addr} />}
            </div>
          </Section>

          <Section title="Money">
            <Row label="Subtotal" value={formatMoney(o.subtotal_cents)} />
            {o.discount_cents > 0 && <Row label="Discount" hint={o.discount_code ?? undefined} value={`−${formatMoney(o.discount_cents)}`} />}
            <Row label="Shipping charged" value={formatMoney(o.shipping_cents)} />
            {o.tax_cents > 0 && <Row label="Tax" value={formatMoney(o.tax_cents)} />}
            <Row label="Total paid" value={formatMoney(o.total_cents)} strong />
            {o.refunded_cents > 0 && <Row label="Refunded" value={`−${formatMoney(o.refunded_cents)}`} tone="bad" />}
            <div className="mt-3 border-t border-white/10 pt-2" />
            <Row label="Production cost" hint={o.actual_production_cents != null ? "actual" : "estimate"} value={`−${formatMoney(production)}`} />
            <Row label="Shipping cost" hint={o.actual_shipping_cost_cents != null ? "actual" : "estimate"} value={`−${formatMoney(shipCost)}`} />
            <Row label="Stripe fee" hint={o.stripe_fee_cents != null ? "actual" : "estimate"} value={`−${formatMoney(estFee)}`} />
            {o.tax_cents > 0 && <Row label="Tax (remitted)" value={`−${formatMoney(o.tax_cents)}`} />}
            <Row label="Profit" value={o.profit_cents == null ? "—" : formatMoney(o.profit_cents)} strong tone={(o.profit_cents ?? 0) < 0 ? "bad" : "ok"} />
            {o.shipping_cents < shipCost && (
              <p className="mt-2 text-xs text-ash">Business subsidized {formatMoney(shipCost - o.shipping_cents)} of shipping on this order.</p>
            )}
          </Section>

          <Section title="References">
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="label text-ash">Stripe payment</dt>
                <dd>{o.stripe_payment_intent_id ? <a className="break-all font-mono text-xs text-fog hover:text-bone" target="_blank" rel="noreferrer" href={`${stripeBase}/payments/${o.stripe_payment_intent_id}`}>{o.stripe_payment_intent_id} ↗</a> : <span className="text-ash">—</span>}</dd>
              </div>
              <div>
                <dt className="label text-ash">Checkout session</dt>
                <dd className="break-all font-mono text-xs text-ash">{o.stripe_checkout_session_id ?? "—"}</dd>
              </div>
              <div>
                <dt className="label text-ash">Printify order</dt>
                <dd>
                  {o.provider_order_id ? (
                    <a className="break-all font-mono text-xs text-fog hover:text-bone" target="_blank" rel="noreferrer" href={`https://printify.com/app/orders`}>{o.provider_order_id} ↗</a>
                  ) : <span className="text-ash">not created</span>}
                  {o.provider_status && <span className="ml-2 text-xs text-ash">({o.provider_status})</span>}
                </dd>
              </div>
              <div>
                <dt className="label text-ash">Approval</dt>
                <dd className="text-xs text-fog">
                  {o.hold_for_approval ? "Held for manual approval" : "Auto-submit"}
                  {o.approved_at && <> · approved {new Date(o.approved_at).toLocaleString()}</>}
                  {o.submitted_at && <> · in production since {new Date(o.submitted_at).toLocaleString()}</>}
                </dd>
              </div>
              {(o.referral_code || Object.keys(o.attribution ?? {}).length > 0) && (
                <div>
                  <dt className="label text-ash">Attribution</dt>
                  <dd className="text-xs text-fog">
                    {o.referral_code && <>ref: {o.referral_code} </>}
                    {Object.entries(o.attribution ?? {}).filter(([k]) => k.startsWith("utm")).map(([k, v]) => `${k.replace("utm_", "")}: ${v}`).join(" · ")}
                  </dd>
                </div>
              )}
            </dl>
          </Section>

          <Section title="Internal note">
            <NoteEditor orderId={o.id} note={o.notes} />
          </Section>
        </div>
      </div>
    </div>
  );
}
