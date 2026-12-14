import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { processDueJobs, reconcileOpenOrders } from "@/lib/orders/fulfillment";
import { reconcilePendingPayments } from "@/lib/orders/payments";

export const maxDuration = 300;

/** "Run now" button: same work as the cron jobs, on demand. */
export const POST = route("admin.jobs.run", async () => {
  await assertAdmin();
  const jobs = await processDueJobs(25);
  const payments = await reconcilePendingPayments();
  const fulfillment = await reconcileOpenOrders();
  return { jobs, payments, fulfillment };
});
