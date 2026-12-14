import { route } from "@/lib/api";
import { assertCron } from "@/lib/cron";
import { reconcileOpenOrders } from "@/lib/orders/fulfillment";
import { reconcilePendingPayments } from "@/lib/orders/payments";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

/**
 * Reconciliation backstop for missed webhooks:
 *  - Stripe sessions that completed but whose webhook never arrived
 *  - paid orders without a provider order
 *  - in-flight provider orders (status + tracking refresh)
 * Also prunes old logs/events.
 */
export const GET = route("cron.reconcile", async (req) => {
  assertCron(req);
  const payments = await reconcilePendingPayments();
  const fulfillment = await reconcileOpenOrders();
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
  await db.from("app_logs").delete().lt("created_at", cutoff).neq("level", "error");
  await db.from("webhook_events").delete().lt("created_at", cutoff).not("processed_at", "is", null);
  return { payments, fulfillment };
});
