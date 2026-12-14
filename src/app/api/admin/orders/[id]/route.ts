import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  addOrderEvent, cancelProviderOrder, enqueueJob, processOrderJobsNow, retryFulfillment, sendOrderToProduction, syncProviderOrder,
} from "@/lib/orders/fulfillment";
import { refundOrder } from "@/lib/orders/payments";

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 120;

export const GET = route<Ctx>("admin.orders.get", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const db = createAdminClient();
  const [{ data: order }, { data: items }, { data: shipments }, { data: events }, { data: jobs }] = await Promise.all([
    db.from("orders").select("*").eq("id", id).maybeSingle(),
    db.from("order_items").select("*").eq("order_id", id),
    db.from("shipments").select("*").eq("order_id", id).order("created_at"),
    db.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("fulfillment_jobs").select("*").eq("order_id", id).order("created_at", { ascending: false }),
  ]);
  if (!order) throw new HttpError(404, "Order not found");
  return { order, items, shipments, events, jobs };
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("cancel_fulfillment") }),
  z.object({ action: z.literal("refund"), amountCents: z.number().int().positive().optional(), reason: z.string().max(400).optional() }),
  z.object({ action: z.literal("note"), note: z.string().max(4000) }),
  z.object({
    action: z.literal("update_address"),
    address: z.object({
      first_name: z.string().min(1), last_name: z.string().min(1), country: z.string().length(2), region: z.string().nullable().optional(),
      address1: z.string().min(1), address2: z.string().nullable().optional(), city: z.string().min(1), zip: z.string().min(1),
      phone: z.string().nullable().optional(), email: z.string().nullable().optional(),
    }),
  }),
  z.object({ action: z.literal("release_hold") }),
]);

/** Manual intervention for fulfillment problems. */
export const POST = route<Ctx>("admin.orders.action", async (req, { params }) => {
  const admin = await assertAdmin();
  const { id } = await params;
  const input = actionSchema.parse(await req.json());
  const db = createAdminClient();
  switch (input.action) {
    case "approve": {
      const { data: o } = await db.from("orders").select("provider_order_id").eq("id", id).single();
      if (!o?.provider_order_id) {
        await db.from("orders").update({ hold_for_approval: false }).eq("id", id);
        await retryFulfillment(id);
      } else {
        await sendOrderToProduction(id, { approvedBy: admin.email ?? admin.id });
      }
      break;
    }
    case "release_hold":
      await db.from("orders").update({ hold_for_approval: false, fulfillment_error: null }).eq("id", id);
      await addOrderEvent(id, "order.hold_released", `Auto-submit enabled for this order by ${admin.email}`);
      await enqueueJob(id, "send_to_production");
      await processOrderJobsNow(id);
      break;
    case "retry":
      await retryFulfillment(id);
      break;
    case "sync":
      await syncProviderOrder(id);
      break;
    case "cancel_fulfillment": {
      const result = await cancelProviderOrder(id);
      if (result === "too_late") throw new HttpError(409, "Printify can't cancel this order anymore (it's already in production). You can still refund the customer.");
      break;
    }
    case "refund":
      await refundOrder(id, input.amountCents, input.reason);
      break;
    case "note":
      await db.from("orders").update({ notes: input.note }).eq("id", id);
      break;
    case "update_address": {
      const { data: o } = await db.from("orders").select("provider_order_id").eq("id", id).single();
      if (o?.provider_order_id) throw new HttpError(409, "Provider order already exists; edit the address in Printify or cancel and retry.");
      await db.from("orders").update({ shipping_address: input.address }).eq("id", id);
      await addOrderEvent(id, "order.address_updated", `Shipping address updated by ${admin.email}`);
      break;
    }
  }
  return { ok: true };
});
