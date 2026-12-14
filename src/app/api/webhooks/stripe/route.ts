import { after, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { requireEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger, errorMessage } from "@/lib/logger";
import { applyChargeRefund, markCheckoutExpired, markOrderPaid, markPaymentFailed } from "@/lib/orders/payments";
import { addOrderEvent, processOrderJobsNow } from "@/lib/orders/fulfillment";

export const maxDuration = 60;

/**
 * Stripe webhook. Signature is verified against the raw body; each event id
 * is recorded once in webhook_events (duplicate deliveries are acknowledged
 * and skipped). Business handlers are idempotent on top of that.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get("stripe-signature");
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(raw, signature ?? "", requireEnv("STRIPE_WEBHOOK_SECRET"));
  } catch (err) {
    await logger.warn("stripe.webhook", "Signature verification failed", { error: errorMessage(err) });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: existing } = await db.from("webhook_events").select("id, processed_at, attempts").eq("source", "stripe").eq("event_id", event.id).maybeSingle();
  if (existing?.processed_at) return NextResponse.json({ received: true, duplicate: true });
  if (!existing) {
    const { error } = await db.from("webhook_events").insert({ source: "stripe", event_id: event.id, type: event.type, payload: event as unknown as Record<string, unknown> });
    if (error && error.code !== "23505") throw new Error(error.message);
  }

  let orderToProcess: string | null = null;
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = await getStripe().checkout.sessions.retrieve((event.data.object as Stripe.Checkout.Session).id, {
          expand: ["discounts.promotion_code"],
        });
        const result = await markOrderPaid(session);
        if (result.changed) orderToProcess = result.orderId;
        break;
      }
      case "checkout.session.async_payment_failed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const orderId = s.metadata?.order_id ?? s.client_reference_id;
        if (orderId) await markPaymentFailed(orderId, "Asynchronous payment failed");
        break;
      }
      case "checkout.session.expired":
        await markCheckoutExpired(event.data.object as Stripe.Checkout.Session);
        break;
      case "charge.refunded":
        await applyChargeRefund(event.data.object as Stripe.Charge);
        break;
      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        const pi = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
        const { data: order } = await db.from("orders").select("id, order_number").eq("stripe_payment_intent_id", pi ?? "").maybeSingle();
        if (order) await addOrderEvent(order.id, "payment.dispute", `Dispute opened: ${dispute.reason} (${(dispute.amount / 100).toFixed(2)})`);
        await logger.error("stripe", "Dispute opened", { disputeId: dispute.id, orderId: order?.id, reason: dispute.reason });
        break;
      }
      default:
        break; // acknowledged, not handled
    }
    await db.from("webhook_events").update({ processed_at: new Date().toISOString(), error: null, attempts: (existing?.attempts ?? 0) + 1 })
      .eq("source", "stripe").eq("event_id", event.id);
  } catch (err) {
    await db.from("webhook_events").update({ error: errorMessage(err).slice(0, 2000), attempts: (existing?.attempts ?? 0) + 1 })
      .eq("source", "stripe").eq("event_id", event.id);
    await logger.error("stripe.webhook", `Handler failed for ${event.type}`, { eventId: event.id, err });
    // 500 => Stripe retries with backoff for up to 3 days.
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  // Create the Printify order after responding, so Stripe gets a fast 200.
  // If this fails, the cron job worker retries it.
  if (orderToProcess) {
    const id = orderToProcess;
    after(async () => {
      try {
        await processOrderJobsNow(id);
      } catch (err) {
        await logger.error("fulfillment", "Immediate fulfillment attempt failed; cron will retry", { orderId: id, err });
      }
    });
  }
  return NextResponse.json({ received: true });
}
