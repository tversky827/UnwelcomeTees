import { after, NextResponse } from "next/server";
import { getProvider } from "@/lib/fulfillment";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger, errorMessage } from "@/lib/logger";
import { syncProviderOrder, addOrderEvent } from "@/lib/orders/fulfillment";

export const maxDuration = 60;

/**
 * Printify webhook (order:*, product:deleted). Verified via HMAC-SHA256
 * (X-Pf-Signature). We treat the payload as a hint and re-fetch the order from
 * the API, so out-of-order or partial payloads can't corrupt state.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const provider = getProvider("printify");
  if (!provider.verifyWebhook(raw, req.headers)) {
    await logger.warn("printify.webhook", "Signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let parsed;
  try {
    parsed = provider.parseWebhook(raw);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }

  const db = createAdminClient();
  const { error: insertErr } = await db.from("webhook_events").insert({ source: "printify", event_id: parsed.eventId, type: parsed.type, payload: JSON.parse(raw) });
  if (insertErr?.code === "23505") {
    const { data } = await db.from("webhook_events").select("processed_at").eq("source", "printify").eq("event_id", parsed.eventId).maybeSingle();
    if (data?.processed_at) return NextResponse.json({ received: true, duplicate: true });
  }

  after(async () => {
    try {
      if (parsed.type.startsWith("order:") && parsed.resourceId) {
        const { data: order } = await db.from("orders").select("id").eq("provider", "printify").eq("provider_order_id", parsed.resourceId).maybeSingle();
        if (order) {
          await syncProviderOrder(order.id);
        } else {
          await logger.warn("printify.webhook", "Webhook for unknown order", { providerOrderId: parsed.resourceId, type: parsed.type });
        }
      } else if (parsed.type === "product:deleted" && parsed.resourceId) {
        const { data: products } = await db.from("products").update({ status: "archived", sync_error: "Deleted in Printify" })
          .eq("provider", "printify").eq("provider_product_id", parsed.resourceId).select("id, title");
        for (const p of products ?? []) await logger.warn("printify.webhook", `Product "${p.title}" was deleted in Printify and archived`, { productId: p.id });
      }
      await db.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("source", "printify").eq("event_id", parsed.eventId);
    } catch (err) {
      await db.from("webhook_events").update({ error: errorMessage(err).slice(0, 2000) }).eq("source", "printify").eq("event_id", parsed.eventId);
      await logger.error("printify.webhook", `Failed processing ${parsed.type}`, { err, resourceId: parsed.resourceId });
      if (parsed.resourceId) {
        const { data: order } = await db.from("orders").select("id").eq("provider_order_id", parsed.resourceId).maybeSingle();
        if (order) await addOrderEvent(order.id, "webhook.error", `Printify ${parsed.type} processing failed: ${errorMessage(err)}`);
      }
    }
  });
  return NextResponse.json({ received: true });
}
