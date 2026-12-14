import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvider, ProviderError } from "@/lib/fulfillment";
import type { FulfillmentProvider, ProviderOrder } from "@/lib/fulfillment/types";
import { logger, errorMessage } from "@/lib/logger";
import { sendDeliveredNotification, sendShippingNotification } from "@/lib/email";
import type { FulfillmentJob, FulfillmentStatus, Order, OrderItem, OrderStatus, Shipment } from "@/lib/types";

/**
 * Order fulfillment pipeline.
 *
 * Paid order ─► job:create_order ─► provider order (held) ─► [auto or manual approval]
 *            ─► job:send_to_production ─► provider webhooks / reconciliation ─► shipments ─► emails
 *
 * Guarantees:
 *  - Exactly one provider order per paid order: DB lock (lock_order_for_submission),
 *    unique (provider, provider_order_id), external_id = our order id, and a
 *    lookup-before-create on retries.
 *  - Every step is a retryable job with exponential backoff; jobs that exhaust
 *    retries are marked dead and surface in Admin → Orders → "Needs attention".
 */

const db = () => createAdminClient();

export async function addOrderEvent(orderId: string, type: string, message: string, data?: Record<string, unknown>) {
  await db().from("order_events").insert({ order_id: orderId, type, message, data: data ?? null });
}

export async function enqueueJob(orderId: string, kind: FulfillmentJob["kind"], delaySeconds = 0): Promise<boolean> {
  const { error } = await db().from("fulfillment_jobs").insert({
    order_id: orderId,
    kind,
    next_run_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
  });
  if (error) {
    if (error.code === "23505") return false; // a live job of this kind already exists
    throw new Error(`enqueueJob: ${error.message}`);
  }
  return true;
}

async function loadOrder(orderId: string): Promise<{ order: Order; items: OrderItem[] }> {
  const { data: order, error } = await db().from("orders").select("*").eq("id", orderId).single();
  if (error || !order) throw new Error(`Order ${orderId} not found`);
  const { data: items } = await db().from("order_items").select("*").eq("order_id", orderId);
  return { order: order as Order, items: (items ?? []) as OrderItem[] };
}

/** Order-level status implied by fulfillment progress (never downgrades refunds/cancellations). */
export function deriveOrderStatus(current: OrderStatus, fulfillment: FulfillmentStatus): OrderStatus {
  if (["refunded", "cancelled", "payment_failed", "expired", "pending_payment"].includes(current)) return current;
  switch (fulfillment) {
    case "delivered":
      return "delivered";
    case "shipped":
      return "shipped";
    case "partially_shipped":
      return "partially_shipped";
    case "submitted":
    case "in_production":
    case "awaiting_approval":
    case "submitting":
    case "on_hold":
      return "fulfilling";
    default:
      return current;
  }
}

const FULFILLMENT_RANK: Record<FulfillmentStatus, number> = {
  unfulfilled: 0, queued: 1, submitting: 2, failed: 2, awaiting_approval: 3, on_hold: 3,
  submitted: 4, in_production: 5, partially_shipped: 6, shipped: 7, delivered: 8, cancelled: 9,
};

/** Webhooks can arrive out of order; only move forward (except hold/cancel which always apply). */
export function nextFulfillmentStatus(current: FulfillmentStatus, incoming: FulfillmentStatus): FulfillmentStatus {
  if (incoming === "cancelled" || incoming === "on_hold") return incoming;
  if (current === "on_hold" && FULFILLMENT_RANK[incoming] >= FULFILLMENT_RANK.submitted) return incoming;
  return FULFILLMENT_RANK[incoming] >= FULFILLMENT_RANK[current] ? incoming : current;
}

// ---------------------------------------------------------------------------
// Step 1: create provider order
// ---------------------------------------------------------------------------
export async function createProviderOrder(orderId: string, opts: { isRetry?: boolean } = {}): Promise<"created" | "exists" | "skipped"> {
  const { order, items } = await loadOrder(orderId);
  if (order.provider_order_id) return "exists";
  if (order.payment_status !== "paid") {
    await addOrderEvent(orderId, "fulfillment.skipped", `Not creating provider order: payment status is ${order.payment_status}`);
    return "skipped";
  }
  if (!order.shipping_address) throw new Error("Order has no shipping address");
  if (!items.length) throw new Error("Order has no items");

  const { data: won, error: lockErr } = await db().rpc("lock_order_for_submission", { p_order_id: orderId });
  if (lockErr) throw new Error(`lock failed: ${lockErr.message}`);
  if (!won) return "skipped"; // someone else is on it, or state changed

  const provider = getProvider(order.provider);
  try {
    let providerOrder: ProviderOrder | null = null;
    if (opts.isRetry) {
      // A previous attempt may have succeeded at Printify but failed before we saved the id.
      providerOrder = await provider.findOrderByExternalId(order.id);
      if (providerOrder) await addOrderEvent(orderId, "fulfillment.recovered", `Found existing provider order ${providerOrder.id}`);
    }
    if (!providerOrder) {
      providerOrder = await provider.createOrder({
        externalId: order.id,
        label: `${order.stripe_checkout_session_id?.startsWith("cs_test_") ? "TEST-" : ""}UW-${order.order_number}`,
        lines: items.map((i) => ({ providerProductId: i.provider_product_id, providerVariantId: Number(i.provider_variant_id), quantity: i.quantity })),
        address: { ...order.shipping_address, email: order.email, phone: order.phone },
        shippingMethod: order.shipping_method === "express" ? "express" : "standard",
      });
    }

    await db()
      .from("orders")
      .update({
        provider_order_id: providerOrder.id,
        provider_status: providerOrder.rawStatus,
        fulfillment_status: "awaiting_approval",
        status: "fulfilling",
        fulfillment_error: null,
        actual_production_cents: providerOrder.productionCostCents,
        actual_shipping_cost_cents: providerOrder.shippingCostCents,
      })
      .eq("id", orderId);
    await addOrderEvent(orderId, "fulfillment.created", `Provider order ${providerOrder.id} created`, { provider: provider.name });

    if (!order.hold_for_approval) {
      // Auto-submit: queue production immediately (separate job = separate retry budget).
      await enqueueJob(orderId, "send_to_production");
    } else {
      await addOrderEvent(orderId, "fulfillment.awaiting_approval", "Held for manual approval (auto-submit is off or order flagged)");
    }
    return "created";
  } catch (err) {
    await db()
      .from("orders")
      .update({ fulfillment_status: "failed", fulfillment_error: errorMessage(err).slice(0, 1000) })
      .eq("id", orderId)
      .eq("fulfillment_status", "submitting");
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Step 2: send to production (auto or on admin approval)
// ---------------------------------------------------------------------------
export async function sendOrderToProduction(orderId: string, opts: { approvedBy?: string } = {}) {
  const { order } = await loadOrder(orderId);
  if (!order.provider_order_id) throw new Error("Provider order not created yet");
  if (order.submitted_at) return "already_submitted";
  if (order.payment_status !== "paid") throw new Error(`Cannot submit: payment status ${order.payment_status}`);

  const provider = getProvider(order.provider);
  try {
    await provider.sendToProduction(order.provider_order_id);
  } catch (err) {
    // If it was already sent (e.g. a previous attempt timed out after succeeding), sync instead of failing.
    if (err instanceof ProviderError && err.status && err.status < 500) {
      const current = await provider.getOrder(order.provider_order_id);
      if (FULFILLMENT_RANK[current.status] >= FULFILLMENT_RANK.submitted && current.status !== "cancelled") {
        await applyProviderOrder(order, current);
        return "already_submitted";
      }
    }
    await db().from("orders").update({ fulfillment_error: errorMessage(err).slice(0, 1000) }).eq("id", orderId);
    throw err;
  }
  const now = new Date().toISOString();
  await db()
    .from("orders")
    .update({
      fulfillment_status: "submitted",
      status: deriveOrderStatus(order.status, "submitted"),
      submitted_at: now,
      approved_at: order.approved_at ?? now,
      fulfillment_error: null,
    })
    .eq("id", orderId);
  await addOrderEvent(orderId, "fulfillment.submitted", opts.approvedBy ? `Approved by ${opts.approvedBy} and sent to production` : "Sent to production automatically");
  return "submitted";
}

// ---------------------------------------------------------------------------
// Sync: pull provider state (webhook-triggered or periodic reconciliation)
// ---------------------------------------------------------------------------
export async function syncProviderOrder(orderId: string) {
  const { order } = await loadOrder(orderId);
  if (!order.provider_order_id) return null;
  const provider = getProvider(order.provider);
  const remote = await provider.getOrder(order.provider_order_id);
  await applyProviderOrder(order, remote);
  return remote;
}

export async function applyProviderOrder(order: Order, remote: ProviderOrder) {
  const fulfillment = nextFulfillmentStatus(order.fulfillment_status, remote.status);
  const patch: Partial<Order> = {
    provider_status: remote.rawStatus,
    fulfillment_status: fulfillment,
    status: deriveOrderStatus(order.status, fulfillment),
  };
  if (remote.productionCostCents != null) patch.actual_production_cents = remote.productionCostCents;
  if (remote.shippingCostCents != null) patch.actual_shipping_cost_cents = remote.shippingCostCents;
  if (remote.sentToProductionAt && !order.submitted_at) patch.submitted_at = remote.sentToProductionAt;
  if ((fulfillment === "shipped" || fulfillment === "partially_shipped") && !order.shipped_at) patch.shipped_at = new Date().toISOString();
  if (fulfillment === "delivered" && !order.delivered_at) patch.delivered_at = new Date().toISOString();
  if (fulfillment === "on_hold" && order.fulfillment_status !== "on_hold") {
    patch.fulfillment_error = `Provider put the order on hold (${remote.rawStatus})`;
    await logger.warn("fulfillment", `Order #${order.order_number} on hold at provider`, { orderId: order.id, status: remote.rawStatus });
  }

  await db().from("orders").update(patch).eq("id", order.id);
  if (fulfillment !== order.fulfillment_status) {
    await addOrderEvent(order.id, "fulfillment.status", `Fulfillment ${order.fulfillment_status} → ${fulfillment}`, { provider_status: remote.rawStatus });
  }

  // Shipments: upsert & notify once per tracking number.
  const updatedOrder = { ...order, ...patch } as Order;
  for (const s of remote.shipments) {
    const { data: existing } = await db()
      .from("shipments")
      .select("*")
      .eq("order_id", order.id)
      .eq("tracking_number", s.trackingNumber)
      .maybeSingle();
    let shipment = existing as Shipment | null;
    if (!shipment) {
      const { data: inserted, error } = await db()
        .from("shipments")
        .insert({
          order_id: order.id,
          carrier: s.carrier,
          tracking_number: s.trackingNumber,
          tracking_url: s.trackingUrl,
          shipped_at: s.shippedAt ?? new Date().toISOString(),
          delivered_at: s.deliveredAt,
        })
        .select()
        .single();
      if (error) {
        if (error.code === "23505") continue; // concurrent insert by another webhook
        throw new Error(error.message);
      }
      shipment = inserted as Shipment;
      await addOrderEvent(order.id, "shipment.created", `Shipped${s.carrier ? ` via ${s.carrier}` : ""}: ${s.trackingNumber}`, { url: s.trackingUrl });
    } else if (s.deliveredAt && !shipment.delivered_at) {
      await db().from("shipments").update({ delivered_at: s.deliveredAt }).eq("id", shipment.id);
      shipment.delivered_at = s.deliveredAt;
    }

    if (!shipment.notified_at) {
      // Claim the notification atomically so concurrent webhooks don't double-send.
      const { data: claimed } = await db()
        .from("shipments")
        .update({ notified_at: new Date().toISOString() })
        .eq("id", shipment.id)
        .is("notified_at", null)
        .select("id");
      if (claimed?.length) await sendShippingNotification(updatedOrder, shipment);
    }
    if (shipment.delivered_at && !shipment.delivered_notified_at) {
      const { data: claimed } = await db()
        .from("shipments")
        .update({ delivered_notified_at: new Date().toISOString() })
        .eq("id", shipment.id)
        .is("delivered_notified_at", null)
        .select("id");
      if (claimed?.length && fulfillment === "delivered") await sendDeliveredNotification(updatedOrder);
    }
  }
}

// ---------------------------------------------------------------------------
// Cancel at provider (refunds)
// ---------------------------------------------------------------------------
export async function cancelProviderOrder(orderId: string): Promise<"cancelled" | "not_created" | "too_late"> {
  const { order } = await loadOrder(orderId);
  if (!order.provider_order_id) {
    // Nothing at provider yet; stop pending creation jobs.
    await db().from("fulfillment_jobs").update({ status: "dead", last_error: "order cancelled" })
      .eq("order_id", orderId).in("status", ["pending", "failed"]);
    await db().from("orders").update({ fulfillment_status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", orderId);
    await addOrderEvent(orderId, "fulfillment.cancelled", "Fulfillment cancelled before provider order was created");
    return "not_created";
  }
  if (order.submitted_at) {
    await addOrderEvent(orderId, "fulfillment.cancel_too_late", "Order already sent to production; it cannot be cancelled at the provider");
    await logger.warn("fulfillment", `Refunded order #${order.order_number} was already in production`, { orderId });
    return "too_late";
  }
  if (order.fulfillment_status === "cancelled") return "cancelled"; // already done (e.g. by the refund)
  const provider = getProvider(order.provider);
  try {
    await provider.cancelOrder(order.provider_order_id);
  } catch (err) {
    // Printify refuses to cancel orders that are already cancelled or past the
    // cancellable stage. Check the real status instead of surfacing a raw error.
    const current = await provider.getOrder(order.provider_order_id).catch(() => null);
    if (current?.status === "cancelled") {
      // fall through and record the cancellation locally
    } else if (current) {
      await addOrderEvent(orderId, "fulfillment.cancel_too_late", `Printify would not cancel (status: ${current.rawStatus})`);
      return "too_late";
    } else {
      throw err;
    }
  }
  await db().from("fulfillment_jobs").update({ status: "dead", last_error: "order cancelled" })
    .eq("order_id", orderId).in("status", ["pending", "failed"]);
  await db().from("orders").update({ fulfillment_status: "cancelled", provider_status: "canceled", cancelled_at: new Date().toISOString() }).eq("id", orderId);
  await addOrderEvent(orderId, "fulfillment.cancelled", `Provider order ${order.provider_order_id} cancelled`);
  return "cancelled";
}

// ---------------------------------------------------------------------------
// Job runner
// ---------------------------------------------------------------------------
/** Backoff schedule: 1m, 5m, 15m, 1h, 3h, 6h, 12h ... */
export function retryDelaySeconds(attempt: number): number {
  const schedule = [60, 300, 900, 3600, 10800, 21600, 43200];
  return schedule[Math.min(attempt - 1, schedule.length - 1)];
}

export async function runJob(job: FulfillmentJob): Promise<"succeeded" | "failed" | "dead"> {
  try {
    switch (job.kind) {
      case "create_order":
        await createProviderOrder(job.order_id, { isRetry: job.attempts > 1 });
        break;
      case "send_to_production":
        await sendOrderToProduction(job.order_id);
        break;
      case "cancel_order":
        await cancelProviderOrder(job.order_id);
        break;
      case "sync_order":
        await syncProviderOrder(job.order_id);
        break;
    }
    await db().from("fulfillment_jobs").update({ status: "succeeded", locked_at: null, last_error: null }).eq("id", job.id);
    return "succeeded";
  } catch (err) {
    const message = errorMessage(err).slice(0, 2000);
    const permanent = err instanceof ProviderError && !err.retryable && err.status !== undefined && err.status < 500 && err.status !== 429;
    const dead = permanent || job.attempts >= job.max_attempts;
    await db()
      .from("fulfillment_jobs")
      .update({
        status: dead ? "dead" : "failed",
        locked_at: null,
        last_error: message,
        next_run_at: new Date(Date.now() + retryDelaySeconds(job.attempts) * 1000).toISOString(),
      })
      .eq("id", job.id);
    await addOrderEvent(job.order_id, dead ? "job.dead" : "job.failed", `${job.kind} attempt ${job.attempts} failed: ${message}`);
    if (dead) {
      await db().from("orders").update({ fulfillment_status: job.kind === "create_order" ? "failed" : undefined, fulfillment_error: message }).eq("id", job.order_id);
      await logger.error("fulfillment", `Job ${job.kind} for order ${job.order_id} needs manual attention`, { jobId: job.id, error: message });
    } else {
      await logger.warn("fulfillment", `Job ${job.kind} failed (attempt ${job.attempts}); will retry`, { jobId: job.id, orderId: job.order_id, error: message });
    }
    return dead ? "dead" : "failed";
  }
}

export async function processDueJobs(limit = 10) {
  const { data, error } = await db().rpc("claim_fulfillment_jobs", { p_limit: limit });
  if (error) throw new Error(`claim_fulfillment_jobs: ${error.message}`);
  const results: Record<string, number> = { succeeded: 0, failed: 0, dead: 0 };
  for (const job of (data ?? []) as FulfillmentJob[]) {
    results[await runJob(job)]++;
  }
  return { processed: (data ?? []).length, ...results };
}

/** Run any due jobs for one order right away (called after payment webhook). */
export async function processOrderJobsNow(orderId: string) {
  for (let i = 0; i < 3; i++) {
    const { data: jobs } = await db()
      .from("fulfillment_jobs")
      .select("*")
      .eq("order_id", orderId)
      .eq("status", "pending")
      .lte("next_run_at", new Date().toISOString())
      .order("created_at");
    if (!jobs?.length) return;
    for (const job of jobs as FulfillmentJob[]) {
      // Claim it (only if still pending) so the cron worker can't run it concurrently.
      const { data: claimed } = await db()
        .from("fulfillment_jobs")
        .update({ status: "running", locked_at: new Date().toISOString(), attempts: job.attempts + 1 })
        .eq("id", job.id)
        .eq("status", "pending")
        .select()
        .maybeSingle();
      if (claimed) await runJob(claimed as FulfillmentJob);
    }
  }
}

// ---------------------------------------------------------------------------
// Manual intervention helpers (admin)
// ---------------------------------------------------------------------------
export async function retryFulfillment(orderId: string) {
  const { order } = await loadOrder(orderId);
  await db().from("fulfillment_jobs").update({ status: "dead", last_error: "superseded by manual retry" })
    .eq("order_id", orderId).in("status", ["pending", "failed"]);
  if (!order.provider_order_id) {
    if (order.fulfillment_status === "submitting") {
      await db().from("orders").update({ fulfillment_status: "failed" }).eq("id", orderId);
    }
    await enqueueJob(orderId, "create_order");
  } else if (!order.submitted_at && !order.hold_for_approval) {
    await enqueueJob(orderId, "send_to_production");
  } else {
    await enqueueJob(orderId, "sync_order");
  }
  await addOrderEvent(orderId, "fulfillment.retry", "Manual retry requested");
  await processOrderJobsNow(orderId);
}

export async function reconcileOpenOrders(provider?: FulfillmentProvider) {
  const client = db();
  const summary = { synced: 0, requeued: 0, errors: 0 };

  // 1) Paid orders stuck without a provider order and no live job.
  const stuckSince = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: stuck } = await client
    .from("orders")
    .select("id, fulfillment_status")
    .eq("payment_status", "paid")
    .is("provider_order_id", null)
    .in("fulfillment_status", ["queued", "submitting"])
    .lt("updated_at", stuckSince)
    .limit(25);
  for (const o of stuck ?? []) {
    if (o.fulfillment_status === "submitting") {
      await client.from("orders").update({ fulfillment_status: "failed" }).eq("id", o.id).eq("fulfillment_status", "submitting");
    }
    if (await enqueueJob(o.id, "create_order")) summary.requeued++;
  }

  // 2) In-flight orders: refresh status + tracking (backstop for missed webhooks).
  const staleSince = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: open } = await client
    .from("orders")
    .select("id")
    .not("provider_order_id", "is", null)
    .in("fulfillment_status", ["awaiting_approval", "submitted", "in_production", "partially_shipped", "shipped", "on_hold"])
    .lt("updated_at", staleSince)
    .order("updated_at")
    .limit(25);
  for (const o of open ?? []) {
    try {
      await syncProviderOrder(o.id);
      summary.synced++;
    } catch (err) {
      summary.errors++;
      await logger.warn("reconcile", `Sync failed for order ${o.id}`, { err });
    }
  }
  void provider;
  return summary;
}
