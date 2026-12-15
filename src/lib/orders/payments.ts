import "server-only";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { getSettings } from "@/lib/settings";
import { allocateDiscount } from "@/lib/pricing";
import { logger } from "@/lib/logger";
import { sendOrderConfirmation, sendRefundNotification } from "@/lib/email";
import { addOrderEvent, cancelProviderOrder, enqueueJob } from "@/lib/orders/fulfillment";
import type { Address, Order, OrderItem } from "@/lib/types";

const db = () => createAdminClient();

function orderIdFromSession(session: Stripe.Checkout.Session): string | null {
  return session.metadata?.order_id ?? session.client_reference_id ?? null;
}

function addressFromSession(session: Stripe.Checkout.Session): { address: Address | null; name: string | null } {
  const ship = session.collected_information?.shipping_details;
  const details = session.customer_details;
  const a = ship?.address ?? details?.address;
  const name = ship?.name ?? details?.name ?? null;
  if (!a || !a.line1 || !a.country) return { address: null, name };
  const [first, ...rest] = (name ?? "Customer").trim().split(/\s+/);
  return {
    name,
    address: {
      first_name: first || "Customer",
      last_name: rest.join(" ") || ".",
      email: details?.email ?? null,
      phone: details?.phone ?? null,
      country: a.country,
      region: a.state ?? null,
      address1: a.line1,
      address2: a.line2 ?? null,
      city: a.city ?? "",
      zip: a.postal_code ?? "",
    },
  };
}

async function fetchStripeFee(paymentIntentId: string | null): Promise<number | null> {
  if (!paymentIntentId) return null;
  try {
    const pi = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge.balance_transaction"] });
    const charge = pi.latest_charge as Stripe.Charge | null;
    const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null;
    return bt?.fee ?? null;
  } catch {
    return null; // fee not yet available; estimate is used until then
  }
}

/**
 * Marks an order paid exactly once (atomic conditional update) and kicks off
 * fulfillment. Safe to call repeatedly for the same session (webhook retries,
 * success-page fallback, reconciliation).
 */
export async function markOrderPaid(session: Stripe.Checkout.Session): Promise<{ orderId: string | null; changed: boolean }> {
  const orderId = orderIdFromSession(session);
  if (!orderId) {
    await logger.warn("stripe", "Checkout session without order_id metadata", { sessionId: session.id });
    return { orderId: null, changed: false };
  }
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    await addOrderEvent(orderId, "payment.pending", `Checkout completed; payment status ${session.payment_status}`);
    return { orderId, changed: false };
  }

  const { data: existing } = await db().from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!existing) {
    await logger.error("stripe", "Paid session references unknown order", { orderId, sessionId: session.id });
    return { orderId, changed: false };
  }
  const order = existing as Order;
  if (order.payment_status !== "unpaid") return { orderId, changed: false };

  const settings = await getSettings();
  const { address, name } = addressFromSession(session);
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const subtotal = session.amount_subtotal ?? order.subtotal_cents;
  const discount = session.total_details?.amount_discount ?? 0;
  const shipping = session.total_details?.amount_shipping ?? session.shipping_cost?.amount_total ?? order.shipping_cents;
  const tax = session.total_details?.amount_tax ?? 0;
  const total = session.amount_total ?? subtotal - discount + shipping + tax;

  // Shipping zone guard: customer picked the domestic rate but ships abroad.
  const rateMeta = session.shipping_cost?.shipping_rate
    ? await safeShippingRateMeta(session.shipping_cost.shipping_rate)
    : null;
  const chosenZone = rateMeta?.zone ?? null;
  const providerShippingCost = rateMeta?.provider_cost ? Number(rateMeta.provider_cost) : order.estimated_shipping_cost_cents;
  let flagReason: string | null = null;
  if (address && chosenZone === "domestic" && address.country !== "US") flagReason = `Domestic shipping chosen for ${address.country}`;
  if (!address) flagReason = "No shipping address collected";
  // Safety net: Stripe test-mode payments never auto-submit to production.
  if (!flagReason && session.livemode === false) flagReason = "Stripe test-mode payment — held so it is never auto-produced";

  const fee = await fetchStripeFee(paymentIntentId);
  const promo = session.discounts?.[0]?.promotion_code;
  const discountCode = order.discount_code ?? (typeof promo === "object" && promo ? (promo as Stripe.PromotionCode).code : null);

  const { data: updated, error } = await db()
    .from("orders")
    .update({
      payment_status: "paid",
      status: "paid",
      fulfillment_status: "queued",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id: paymentIntentId,
      stripe_customer_id: typeof session.customer === "string" ? session.customer : session.customer?.id ?? null,
      email: session.customer_details?.email ?? order.email,
      customer_name: name ?? order.customer_name,
      phone: session.customer_details?.phone ?? order.phone,
      shipping_address: address,
      subtotal_cents: subtotal,
      discount_cents: discount,
      shipping_cents: shipping,
      tax_cents: tax,
      total_cents: total,
      stripe_fee_cents: fee,
      estimated_shipping_cost_cents: providerShippingCost,
      discount_code: discountCode,
      hold_for_approval: !settings.auto_submit_orders || Boolean(flagReason),
      fulfillment_error: flagReason,
    })
    .eq("id", orderId)
    .eq("payment_status", "unpaid") // <- idempotency: only the first caller wins
    .select()
    .maybeSingle();
  if (error) throw new Error(`markOrderPaid: ${error.message}`);
  if (!updated) return { orderId, changed: false };

  // Allocate the order discount over the lines for per-product profit analytics.
  const { data: itemsData } = await db().from("order_items").select("*").eq("order_id", orderId).order("created_at");
  const items = (itemsData ?? []) as OrderItem[];
  if (discount > 0 && items.length) {
    const parts = allocateDiscount(items.map((i) => i.unit_price_cents * i.quantity), discount);
    await Promise.all(
      items.map((i, idx) =>
        db().from("order_items").update({ discount_cents: parts[idx], total_cents: i.unit_price_cents * i.quantity - parts[idx] }).eq("id", i.id),
      ),
    );
  }

  if (discountCode) await db().rpc("increment_discount_redemption", { p_code: discountCode });

  await db().from("analytics_events").insert(
    items.map((i) => ({
      event_type: "purchase",
      session_id: (order.attribution as Record<string, string>)?.session_id ?? null,
      user_id: order.user_id,
      product_id: i.product_id,
      design_id: i.design_id,
      collection_id: i.collection_id,
      order_id: orderId,
      quantity: i.quantity,
      value_cents: i.total_cents,
      referral_code: order.referral_code,
      utm_source: (order.attribution as Record<string, string>)?.utm_source ?? null,
      utm_medium: (order.attribution as Record<string, string>)?.utm_medium ?? null,
      utm_campaign: (order.attribution as Record<string, string>)?.utm_campaign ?? null,
    })),
  );

  await addOrderEvent(orderId, "payment.succeeded", `Payment received (${(total / 100).toFixed(2)} ${session.currency?.toUpperCase()})`, {
    session: session.id,
    payment_intent: paymentIntentId,
  });
  if (flagReason) {
    await addOrderEvent(orderId, "order.flagged", flagReason);
    await logger.warn("orders", `Order #${order.order_number} flagged: ${flagReason}`, { orderId });
  }

  // Buyer ticked "email me about new drops" at checkout → add to the newsletter list.
  const buyerEmail = updated.email?.toLowerCase();
  if (session.consent?.promotions === "opt_in" && buyerEmail) {
    const { error: subErr } = await db()
      .from("newsletter_subscribers")
      .upsert({ email: buyerEmail, source: "checkout", referral_code: order.referral_code ?? null, unsubscribed_at: null }, { onConflict: "email" });
    if (subErr) await logger.warn("orders", `Newsletter opt-in not saved for order #${order.order_number}: ${subErr.message}`, { orderId });
    else await addOrderEvent(orderId, "marketing.opt_in", "Customer opted in to marketing emails at checkout");
  }

  await enqueueJob(orderId, "create_order");
  await sendOrderConfirmation(updated as Order, items);
  return { orderId, changed: true };
}

async function safeShippingRateMeta(rate: string | Stripe.ShippingRate): Promise<Record<string, string> | null> {
  try {
    const r = typeof rate === "string" ? await getStripe().shippingRates.retrieve(rate) : rate;
    return r.metadata ?? null;
  } catch {
    return null;
  }
}

export async function markPaymentFailed(orderId: string, reason: string) {
  await db().from("orders").update({ payment_status: "failed", status: "payment_failed" }).eq("id", orderId).eq("payment_status", "unpaid");
  await addOrderEvent(orderId, "payment.failed", reason);
}

export async function markCheckoutExpired(session: Stripe.Checkout.Session) {
  const orderId = orderIdFromSession(session);
  if (!orderId) return;
  await db().from("orders").update({ status: "expired" }).eq("id", orderId).eq("status", "pending_payment");
}

/**
 * Sync refund state from a Stripe charge (charge.refunded webhook, or right
 * after an admin refund). Full refunds cancel fulfillment if not yet in production.
 */
export async function applyChargeRefund(charge: Stripe.Charge) {
  const piId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!piId) return;
  const { data } = await db().from("orders").select("*").eq("stripe_payment_intent_id", piId).maybeSingle();
  if (!data) {
    await logger.warn("stripe", "Refund for unknown payment intent", { piId });
    return;
  }
  const order = data as Order;
  const refunded = charge.amount_refunded;
  if (refunded <= order.refunded_cents) return; // already applied
  const full = refunded >= charge.amount;
  await db()
    .from("orders")
    .update({
      refunded_cents: refunded,
      payment_status: full ? "refunded" : "partially_refunded",
      status: full ? "refunded" : order.status,
    })
    .eq("id", order.id);
  await addOrderEvent(order.id, "payment.refunded", `${full ? "Full" : "Partial"} refund: ${((refunded - order.refunded_cents) / 100).toFixed(2)}`);
  await sendRefundNotification(order, refunded - order.refunded_cents);

  if (full && !["cancelled", "shipped", "delivered", "partially_shipped"].includes(order.fulfillment_status)) {
    try {
      await cancelProviderOrder(order.id);
    } catch (err) {
      await logger.error("fulfillment", `Could not cancel provider order for refunded order #${order.order_number}`, { err, orderId: order.id });
      await enqueueJob(order.id, "cancel_order", 60);
    }
  }
}

/** Admin-initiated refund. Webhook (charge.refunded) is the source of truth. */
export async function refundOrder(orderId: string, amountCents?: number, reason?: string) {
  const { data } = await db().from("orders").select("*").eq("id", orderId).single();
  const order = data as Order;
  if (!order?.stripe_payment_intent_id) throw new Error("Order has no payment to refund");
  const remaining = order.total_cents - order.refunded_cents;
  const amount = Math.min(amountCents ?? remaining, remaining);
  if (amount <= 0) throw new Error("Nothing left to refund");
  const refund = await getStripe().refunds.create(
    {
      payment_intent: order.stripe_payment_intent_id,
      amount,
      reason: "requested_by_customer",
      metadata: { order_id: orderId, note: (reason ?? "").slice(0, 400) },
    },
    { idempotencyKey: `refund-${orderId}-${order.refunded_cents}-${amount}` },
  );
  await addOrderEvent(orderId, "refund.requested", `Refund of ${(amount / 100).toFixed(2)} requested${reason ? `: ${reason}` : ""}`, { refund: refund.id });
  // Apply immediately so the admin sees it; the webhook re-applies idempotently.
  const pi = await getStripe().paymentIntents.retrieve(order.stripe_payment_intent_id, { expand: ["latest_charge"] });
  if (pi.latest_charge && typeof pi.latest_charge === "object") await applyChargeRefund(pi.latest_charge);
  return refund;
}

/** Backstop for missed webhooks: check pending sessions older than 15 minutes. */
export async function reconcilePendingPayments() {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const until = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await db()
    .from("orders")
    .select("id, stripe_checkout_session_id")
    .eq("status", "pending_payment")
    .not("stripe_checkout_session_id", "is", null)
    .lt("created_at", since)
    .gt("created_at", until)
    .limit(25);
  let paid = 0;
  let expired = 0;
  for (const o of data ?? []) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(o.stripe_checkout_session_id!, { expand: ["discounts.promotion_code"] });
      if (session.status === "complete" && session.payment_status === "paid") {
        const r = await markOrderPaid(session);
        if (r.changed) {
          paid++;
          await logger.warn("reconcile", "Recovered paid order from missed webhook", { orderId: o.id });
        }
      } else if (session.status === "expired") {
        await markCheckoutExpired(session);
        expired++;
      }
    } catch (err) {
      await logger.warn("reconcile", "Could not reconcile checkout session", { orderId: o.id, err });
    }
  }
  return { paid, expired };
}
